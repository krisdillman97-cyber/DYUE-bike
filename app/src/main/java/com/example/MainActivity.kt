package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.example.ui.theme.MyApplicationTheme
import java.util.UUID

class MainActivity : ComponentActivity() {

    private val SERVICE_UUID_STRING = "e091b7d6-3e4b-4b24-9b2f-767dffdd12f0"
    private val CHAR_UUID_STRING = "e0913982-3e4b-4b24-9b2f-767dffdd12f0"

    private var bluetoothAdapter: BluetoothAdapter? = null
    private var bluetoothGatt: BluetoothGatt? = null
    private var isScanning = false
    private var webViewInstance: WebView? = null
    private val handler = Handler(Looper.getMainLooper())

    private val requiredPermissions: Array<String>
        get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            )
        } else {
            arrayOf(
                Manifest.permission.BLUETOOTH,
                Manifest.permission.BLUETOOTH_ADMIN,
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            )
        }

    private val requestPermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val allGranted = results.all { it.value }
        if (allGranted) {
            setupViews(true)
        } else {
            Toast.makeText(this, "Bluetooth/Location permissions are required to scan for the ebike's P6-BT-PCB module.", Toast.LENGTH_LONG).show()
            setupViews(false)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val alreadyGranted = requiredPermissions.all {
            ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
        }

        setupViews(alreadyGranted)
    }

    private fun setupViews(permissionsGranted: Boolean) {
        setContent {
            MyApplicationTheme {
                var isGranted by remember { mutableStateOf(permissionsGranted) }

                MainDashboardScreen(
                    webViewUrl = "file:///android_asset/index.html",
                    permissionsGranted = isGranted,
                    onPermissionRequest = {
                        requestPermissionsLauncher.launch(requiredPermissions)
                    },
                    onSimulateNativeTelemetry = { speed, battery, lights, err ->
                        sendSimulatedPacket(speed, battery, lights, err)
                    },
                    onWebViewCreated = { webView ->
                        configureWebView(webView)
                        webViewInstance = webView
                    }
                )
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(webView: WebView) {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        
        // Ensure standard scaling
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        
        // Debugging logs from WebView mapped to Logcat
        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                consoleMessage?.let {
                    Log.d("DYU_WebView", "[${it.messageLevel()}] ${it.message()} -- From line ${it.lineNumber()} of ${it.sourceId()}")
                }
                return true
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                Log.d("DYU_WebView", "Dashboard successfully loaded inside WebView!")
            }
        }

        // Bind Custom Javascript Interface
        webView.addJavascriptInterface(AndroidBluetoothBridge(this), "AndroidBluetoothBridge")
        
        // Load target app asset index
        webView.loadUrl("file:///android_asset/index.html")
    }

    // Android-side Developer Simulated GATT notifications channel
    private fun sendSimulatedPacket(speed: Int, battery: Int, lights: Boolean, err: Int) {
        runOnUiThread {
            webViewInstance?.evaluateJavascript(
                "window.onAndroidBluetoothData($speed, $battery, ${if (lights) 1 else 0}, $err)",
                null
            )
        }
    }

    // Native Bluetooth connect & scan methods
    @SuppressLint("MissingPermission")
    fun startNativeBluetoothConnection() {
        Log.d("DYU_BLE", "Starting Native Bluetooth scanning workflow...")
        val bluetoothManager = getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
        bluetoothAdapter = bluetoothManager.adapter

        if (bluetoothAdapter == null || !bluetoothAdapter!!.isEnabled) {
            Toast.makeText(this, "Please request user to launch and turn on Bluetooth", Toast.LENGTH_LONG).show()
            // Gracefully pass callback
            sendSimulatedPacket(0, 85, false, 0)
            return
        }

        if (isScanning) return
        isScanning = true

        val scanner = bluetoothAdapter!!.bluetoothLeScanner
        if (scanner == null) {
            Log.e("DYU_BLE", "BLE scanner module unavailable")
            return
        }

        val filters = listOf(
            ScanFilter.Builder().setDeviceName("P6-BT-PCB").build()
        )
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()

        Toast.makeText(this, "Attempting native detection of P6-BT-PCB...", Toast.LENGTH_SHORT).show()
        scanner.startScan(filters, settings, scanCallback)

        // Stop scanning after 10s to conserve diagnostic battery overhead
        handler.postDelayed({
            if (isScanning) {
                stopNativeScan()
                Toast.makeText(this, "Discovery scanner timing window closed.", Toast.LENGTH_SHORT).show()
            }
        }, 10000)
    }

    private val scanCallback = object : ScanCallback() {
        @SuppressLint("MissingPermission")
        override fun onScanResult(callbackType: Int, result: ScanResult?) {
            result?.device?.let { device ->
                Log.d("DYU_BLE", "Found eBike GATT node: ${device.name} (${device.address})")
                stopNativeScan()
                connectToDevice(device)
            }
        }

        override fun onScanFailed(errorCode: Int) {
            Log.e("DYU_BLE", "Hardware LE Scan failed: $errorCode")
            isScanning = false
        }
    }

    @SuppressLint("MissingPermission")
    private fun stopNativeScan() {
        if (!isScanning) return
        bluetoothAdapter?.bluetoothLeScanner?.stopScan(scanCallback)
        isScanning = false
    }

    @SuppressLint("MissingPermission")
    private fun connectToDevice(device: BluetoothDevice) {
        Log.d("DYU_BLE", "Opening connection matrix with eBike target GATT...")
        bluetoothGatt = device.connectGatt(this, false, gattCallback)
    }

    private val gattCallback = object : BluetoothGattCallback() {
        @SuppressLint("MissingPermission")
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                Log.d("DYU_BLE", "GATT physical channel opened. Querying hardware descriptors...")
                gatt.discoverServices()
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                Log.d("DYU_BLE", "GATT connection severed.")
                bluetoothGatt = null
                runOnUiThread {
                    webViewInstance?.evaluateJavascript("window.onAndroidBluetoothData(0, 0, 0, 0)", null)
                }
            }
        }

        @SuppressLint("MissingPermission")
        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                Log.d("DYU_BLE", "Discovery complete mapping target services...")
                val service = gatt.getService(UUID.fromString(SERVICE_UUID_STRING))
                val characteristic = service?.getCharacteristic(UUID.fromString(CHAR_UUID_STRING))
                if (characteristic != null) {
                    gatt.setCharacteristicNotification(characteristic, true)
                    Log.d("DYU_BLE", "Asynchronous subscription registered for telemetry notifications.")
                } else {
                    Log.e("DYU_BLE", "Expected characteristic descriptor was not present in remote GATT catalog.")
                }
            } else {
                Log.e("DYU_BLE", "Remote service indexing query failed: $status")
            }
        }

        @Deprecated("Deprecated in Java")
        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic
        ) {
            parseAndSendNativeTelemetry(characteristic.value)
        }

        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray
        ) {
            parseAndSendNativeTelemetry(value)
        }
    }

    private fun parseAndSendNativeTelemetry(value: ByteArray) {
        if (value.size >= 4) {
            val b0 = value[0].toInt() and 0xFF
            val b1 = value[1].toInt() and 0xFF
            val b2 = value[2].toInt() and 0xFF
            val b3 = value[3].toInt() and 0xFF

            runOnUiThread {
                webViewInstance?.evaluateJavascript(
                    "window.onAndroidBluetoothData($b0, $b1, $b2, $b3)",
                    null
                )
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            bluetoothGatt?.close()
        } catch (e: Exception) {
            Log.e("DYU_BLE", "Failed releasing signoffs on profile destroy cycle", e)
        }
    }
}

// Custom Javascript Proxy Interfacer
class AndroidBluetoothBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun startDeviceScan() {
        activity.runOnUiThread {
            activity.startNativeBluetoothConnection()
        }
    }
}

@Composable
fun MainDashboardScreen(
    webViewUrl: String,
    permissionsGranted: Boolean,
    onPermissionRequest: () -> Unit,
    onSimulateNativeTelemetry: (Int, Int, Boolean, Int) -> Unit,
    onWebViewCreated: (WebView) -> Unit
) {
    var showDevTools by remember { mutableStateOf(false) }

    Scaffold(
        modifier = Modifier.fillMaxSize()
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            if (!permissionsGranted) {
                // Beautiful Slate-colored permission request screen
                PermissionRequestScreen(onPermissionRequest)
            } else {
                // Main split viewport hosting interactive Glb digital twin canvas
                Column(modifier = Modifier.fillMaxSize()) {
                    Box(modifier = Modifier.weight(1f)) {
                        AndroidView(
                            factory = { context ->
                                WebView(context).apply {
                                    onWebViewCreated(this)
                                }
                            },
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    // Native Hybrid Command Interface
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(8.dp),
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "Android Native GATT Bridge Controller",
                                    color = Color(0xFF3B82F6),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    fontFamily = FontFamily.Monospace
                                )
                                Button(
                                    onClick = { showDevTools = !showDevTools },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = if (showDevTools) Color(0xFF3B82F6) else Color(0xFF1E293B)
                                    ),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 2.dp),
                                    modifier = Modifier.height(28.dp)
                                ) {
                                    Text(if (showDevTools) "Hide" else "Show Diagnostics", fontSize = 10.sp)
                                }
                            }

                            if (showDevTools) {
                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    text = "Simulates physical telemetry packets generated by Native BLE scanning stack into WebView listener observers. Perfect for emulator testing.",
                                    color = Color.LightGray,
                                    fontSize = 10.sp,
                                    lineHeight = 14.sp
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Button(
                                        onClick = { onSimulateNativeTelemetry(245, 95, true, 0) },
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981)),
                                        modifier = Modifier.weight(1f),
                                        contentPadding = PaddingValues(0.dp)
                                    ) {
                                        Text("Cruising (24.5km/h, LED)", fontSize = 9.sp, textAlign = TextAlign.Center)
                                    }
                                    Button(
                                        onClick = { onSimulateNativeTelemetry(0, 15, false, 6) },
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFEF4444)),
                                        modifier = Modifier.weight(1f),
                                        contentPadding = PaddingValues(0.dp)
                                    ) {
                                        Text("Motor Error E06", fontSize = 9.sp, textAlign = TextAlign.Center)
                                    }
                                    Button(
                                        onClick = { onSimulateNativeTelemetry(0, 100, false, 0) },
                                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF64748B)),
                                        modifier = Modifier.weight(1f),
                                        contentPadding = PaddingValues(0.dp)
                                    ) {
                                        Text("Reset Idle State", fontSize = 9.sp, textAlign = TextAlign.Center)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun PermissionRequestScreen(onPermissionRequest: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0D1117))
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Icon(
            imageVector = Icons.Default.Warning,
            contentDescription = "Bluetooth Needed",
            tint = Color(0xFFF59E0B),
            modifier = Modifier.size(64.dp)
        )
        Spacer(modifier = Modifier.height(16.dp))
        Text(
            text = "E-BIKE TELEMETRY PROXY",
            color = Color.White,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            letterSpacing = 1.5.sp
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "The digital twin requires Android Bluetooth and location permissions to scan for the custom 'P6-BT-PCB' serial board module on your ebike.",
            color = Color(0xFF8B949E),
            fontSize = 13.sp,
            textAlign = TextAlign.Center,
            lineHeight = 18.sp
        )
        Spacer(modifier = Modifier.height(24.dp))
        Button(
            onClick = onPermissionRequest,
            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF238636)),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
        ) {
            Text(
                "GRANT HARDWARE ACCESS",
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.sp
            )
        }
    }
}
