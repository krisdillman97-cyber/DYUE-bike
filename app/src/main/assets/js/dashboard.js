// DYU D3 Mini eBike Digital Twin Dashboard
// Core WebSocket & Web Bluetooth & 3D WebGL (Babylon.js) Engine

window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('renderCanvas');
    let engine;
    let scene;
    let camera;
    
    // Telemetry Observables
    let currentTelemetry = {
        speed: 0.0,
        battery: 100,
        lights: false,
        errorCode: "NONE",
        rawBytes: new Uint8Array([0, 0, 0, 0])
    };

    // 3D Objects references
    let headlightBeam = null;
    let headlightGlowMat = null;
    let consoleAdtTexture = null;
    let consoleAdtContainer = null;
    let consoleScreenMesh = null;
    let wheels = [];
    
    // Web Bluetooth API configurations
    const BLE_SERVICE_UUID = "e091a7d6-3e4b-4b24-9b2f-767dffdd12f0"; // Typical serialized serial service
    const BLE_CHAR_UUID    = "e0913982-3e4b-4b24-9b2f-767dffdd12f0"; // Typical serialized notification characteristic
    let bleDevice = null;
    let bleCharacteristic = null;
    
    // UI Elements
    const btnConnectBle = document.getElementById('btnConnectBle');
    const connectionStatusBadge = document.getElementById('connectionStatusBadge');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const decoderLogs = document.getElementById('decoderLogs');
    
    // LIVE HUD Elements
    const liveSpeed = document.getElementById('liveSpeed');
    const liveBattery = document.getElementById('liveBattery');
    const liveLights = document.getElementById('liveLights');
    const liveErrors = document.getElementById('liveErrors');

    // Simulation controls
    const simModeCheckbox = document.getElementById('simModeCheckbox');
    const simPanel = document.getElementById('simPanel');
    const sliderSpeed = document.getElementById('sliderSpeed');
    const sliderBattery = document.getElementById('sliderBattery');
    const valSimSpeed = document.getElementById('valSimSpeed');
    const valSimBat = document.getElementById('valSimBat');
    const btnHeadlightToggle = document.getElementById('btnHeadlightToggle');
    const btnErrorTrigger = document.getElementById('btnErrorTrigger');
    const safetyWarningPill = document.getElementById('safetyWarningPill');
    
    // Camera Trigger buttons
    const btnCamFull = document.getElementById('btnCamFull');
    const btnCamConsole = document.getElementById('btnCamConsole');
    const btnCamFront = document.getElementById('btnCamFront');

    // Initialize Decoder Logs with beautiful timestamping
    function logToConsole(message, type = 'info') {
        const timestamp = new Date().toISOString().split('T')[1].substring(0, 8);
        let colorClass = 'text-slate-300';
        if (type === 'success') colorClass = 'text-green-400 font-bold';
        if (type === 'error') colorClass = 'text-red-400 font-bold';
        if (type === 'warn') colorClass = 'text-amber-500';
        if (type === 'ble') colorClass = 'text-blue-400 font-bold';

        const line = document.createElement('div');
        line.className = `tracking-tight leading-relaxed ${colorClass}`;
        line.innerHTML = `<span class="text-slate-500">[${timestamp}]</span> ${message}`;
        decoderLogs.appendChild(line);
        decoderLogs.scrollTop = decoderLogs.scrollHeight;
    }

    // Initialize Babylon.js Scene
    function createScene() {
        const scene = new BABYLON.Scene(engine);
        scene.clearColor = new BABYLON.Color4(0.04, 0.06, 0.1, 1.0); // Cosmic midnight slate
        
        // Setup Ambient Glow layer for high performance emissive neon lights
        const gl = new BABYLON.GlowLayer("glowLayer", scene);
        gl.intensity = 1.3;

        // Custom professional camera setup
        camera = new BABYLON.ArcRotateCamera(
            "ArcRotateCamera", 
            -Math.PI / 1.8, 
            Math.PI / 2.1, 
            3.5, 
            new BABYLON.Vector3(0, 0.6, 0), 
            scene
        );
        camera.attachControl(canvas, true);
        camera.useFramingBehavior = false;
        camera.wheelPrecision = 50;
        camera.alphaUpperLimit = null; // Infinite orbit
        camera.betaUpperLimit = Math.PI / 1.9; // Prevent clipping underground
        camera.lowerRadiusLimit = 0.8;
        camera.upperRadiusLimit = 7.0;

        // Dynamic Lighting
        const keyLight = new BABYLON.DirectionalLight("keyLight", new BABYLON.Vector3(-1, -2, 1), scene);
        keyLight.position = new BABYLON.Vector3(5, 10, -5);
        keyLight.intensity = 1.0;
        
        const rimLight = new BABYLON.DirectionalLight("rimLight", new BABYLON.Vector3(1, -1, -1), scene);
        rimLight.intensity = 0.5;
        
        const ambientLight = new BABYLON.HemisphericLight("ambientLight", new BABYLON.Vector3(0, 1, 0), scene);
        ambientLight.intensity = 0.65;
        ambientLight.groundColor = new BABYLON.Color3(0.08, 0.12, 0.2);

        // Ground stage with grids
        const stage = BABYLON.MeshBuilder.CreateGround("groundStage", {width: 20, height: 20}, scene);
        const stageMaterial = new BABYLON.StandardMaterial("stageMaterial", scene);
        stageMaterial.diffuseColor = new BABYLON.Color3(0.08, 0.11, 0.18);
        stageMaterial.specularColor = new BABYLON.Color3(0.1, 0.15, 0.25);
        stageMaterial.roughness = 0.8;
        stage.material = stageMaterial;

        // Procedural Grid Design
        const gridMaterial = new BABYLON.StandardMaterial("gridMat", scene);
        gridMaterial.diffuseColor = new BABYLON.Color3(0, 0, 0);
        gridMaterial.emissiveColor = new BABYLON.Color3(0.05, 0.12, 0.25); // Subtle technological grid
        gridMaterial.wireframe = true;
        const grid = BABYLON.MeshBuilder.CreateGround("grid", {width: 20, height: 20, subdivisions: 40}, scene);
        grid.position.y = 0.005; // avoid z-fighting
        grid.material = gridMaterial;

        // Compile DYU D3 Mini eBike Digital Twin Model
        buildProceduralDyuD3(scene);

        return scene;
    }

    // Build highly aesthetic high-fidelity procedural 3D model of DYU D3 Mini ebike as a solid fallback
    // The model resembles the iconic 12-inch circular ring chassis, wheels, folding steering, seat, console and headlight
    function buildProceduralDyuD3(scene) {
        logToConsole("Generating 3D digital twin meshes...", "info");

        // Custom metallic materials
        const carbonMaterial = new BABYLON.StandardMaterial("carbonMat", scene);
        carbonMaterial.diffuseColor = new BABYLON.Color3(0.1, 0.11, 0.15);
        carbonMaterial.specularColor = new BABYLON.Color3(0.4, 0.4, 0.4);
        carbonMaterial.roughness = 0.15;

        const neonBlueMaterial = new BABYLON.StandardMaterial("neonBlueMat", scene);
        neonBlueMaterial.diffuseColor = new BABYLON.Color3(0.1, 0.4, 1.0);
        neonBlueMaterial.emissiveColor = new BABYLON.Color3(0.1, 0.4, 0.8);
        neonBlueMaterial.specularColor = new BABYLON.Color3(1, 1, 1);

        const rubberMaterial = new BABYLON.StandardMaterial("rubberMat", scene);
        rubberMaterial.diffuseColor = new BABYLON.Color3(0.05, 0.05, 0.05);
        rubberMaterial.specularColor = new BABYLON.Color3(0.02, 0.02, 0.02);
        rubberMaterial.roughness = 0.95;

        const steelMaterial = new BABYLON.StandardMaterial("steelMat", scene);
        steelMaterial.diffuseColor = new BABYLON.Color3(0.6, 0.62, 0.65);
        steelMaterial.specularColor = new BABYLON.Color3(0.9, 0.91, 0.95);
        steelMaterial.roughness = 0.2;

        const mainContainer = new BABYLON.TransformNode("DyuD3Root", scene);

        // 1. Signature DYU D3 Loop Frame (Circle handle chassis)
        const frameLoop = BABYLON.MeshBuilder.CreateTorus("frameLoop", {
            diameter: 0.8,
            thickness: 0.08,
            tessellation: 48
        }, scene);
        frameLoop.rotation.z = Math.PI / 2;
        frameLoop.position.y = 0.5;
        frameLoop.position.x = 0;
        frameLoop.material = carbonMaterial;
        frameLoop.parent = mainContainer;

        // Frame reinforcement and structural rods
        const rearStay = BABYLON.MeshBuilder.CreateCylinder("rearStay", {height: 0.75, diameter: 0.05}, scene);
        rearStay.rotation.z = Math.PI / 5;
        rearStay.position.set(-0.35, 0.35, 0);
        rearStay.material = carbonMaterial;
        rearStay.parent = mainContainer;

        const chainStay = BABYLON.MeshBuilder.CreateCylinder("chainStay", {height: 0.6, diameter: 0.05}, scene);
        chainStay.rotation.z = Math.PI / 2;
        chainStay.position.set(-0.3, 0.15, 0);
        chainStay.material = carbonMaterial;
        chainStay.parent = mainContainer;

        const frontNeckSupport = BABYLON.MeshBuilder.CreateCylinder("frontSupport", {height: 0.7, diameter: 0.05}, scene);
        frontNeckSupport.rotation.z = -Math.PI / 4;
        frontNeckSupport.position.set(0.3, 0.45, 0);
        frontNeckSupport.material = carbonMaterial;
        frontNeckSupport.parent = mainContainer;

        // 2. Wheels (12-inch responsive tyres)
        const frontWheelNode = new BABYLON.TransformNode("FrontWheelNode", scene);
        frontWheelNode.position.set(0.65, 0.2, 0);
        frontWheelNode.parent = mainContainer;

        const rearWheelNode = new BABYLON.TransformNode("RearWheelNode", scene);
        rearWheelNode.position.set(-0.65, 0.2, 0);
        rearWheelNode.parent = mainContainer;

        // Front Tyre
        const frontTyre = BABYLON.MeshBuilder.CreateTorus("frontTyre", {
            diameter: 0.4,
            thickness: 0.07,
            tessellation: 36
        }, scene);
        frontTyre.rotation.z = Math.PI / 2;
        frontTyre.material = rubberMaterial;
        frontTyre.parent = frontWheelNode;

        const frontRim = BABYLON.MeshBuilder.CreateCylinder("frontRim", {height: 0.05, diameter: 0.3}, scene);
        frontRim.rotation.x = Math.PI / 2;
        frontRim.material = steelMaterial;
        frontRim.parent = frontWheelNode;

        // Rear Tyre
        const rearTyre = BABYLON.MeshBuilder.CreateTorus("rearTyre", {
            diameter: 0.4,
            thickness: 0.07,
            tessellation: 36
        }, scene);
        rearTyre.rotation.z = Math.PI / 2;
        rearTyre.material = rubberMaterial;
        rearTyre.parent = rearWheelNode;

        const rearRim = BABYLON.MeshBuilder.CreateCylinder("rearRim", {height: 0.05, diameter: 0.3}, scene);
        rearRim.rotation.x = Math.PI / 2;
        rearRim.material = steelMaterial;
        rearRim.parent = rearWheelNode;

        // Hub detailing
        const frontHub = BABYLON.MeshBuilder.CreateCylinder("frontHub", {height: 0.08, diameter: 0.08}, scene);
        frontHub.rotation.x = Math.PI / 2;
        frontHub.material = neonBlueMaterial;
        frontHub.parent = frontWheelNode;

        const rearHub = BABYLON.MeshBuilder.CreateCylinder("rearHub", {height: 0.08, diameter: 0.08}, scene);
        rearHub.rotation.x = Math.PI / 2;
        rearHub.material = neonBlueMaterial;
        rearHub.parent = rearWheelNode;

        // Track wheels for rotation telemetry
        wheels.push(frontWheelNode);
        wheels.push(rearWheelNode);

        // 3. Forks and Neck assembly (Stem height & rotation)
        const frontForkLeft = BABYLON.MeshBuilder.CreateCylinder("frontForkL", {height: 0.5, diameter: 0.03}, scene);
        frontForkLeft.position.set(0.65, 0.4, 0.07);
        frontForkLeft.rotation.z = -Math.PI / 10;
        frontForkLeft.material = carbonMaterial;
        frontForkLeft.parent = mainContainer;

        const frontForkRight = BABYLON.MeshBuilder.CreateCylinder("frontForkR", {height: 0.5, diameter: 0.03}, scene);
        frontForkRight.position.set(0.65, 0.4, -0.07);
        frontForkRight.rotation.z = -Math.PI / 10;
        frontForkRight.material = carbonMaterial;
        frontForkRight.parent = mainContainer;

        // Neck (Handlebar Stem)
        const neckStem = BABYLON.MeshBuilder.CreateCylinder("neckStem", {height: 0.65, diameter: 0.04}, scene);
        neckStem.position.set(0.5, 0.9, 0);
        neckStem.rotation.z = -Math.PI / 12; // tilted backwards
        neckStem.material = carbonMaterial;
        neckStem.parent = mainContainer;

        // Handlebars
        const handlebarCenter = BABYLON.MeshBuilder.CreateCylinder("handlebarCenter", {height: 0.45, diameter: 0.03}, scene);
        handlebarCenter.position.set(0.42, 1.25, 0);
        handlebarCenter.rotation.x = Math.PI / 2;
        handlebarCenter.material = carbonMaterial;
        handlebarCenter.parent = mainContainer;

        const gripL = BABYLON.MeshBuilder.CreateCylinder("gripL", {height: 0.08, diameter: 0.035}, scene);
        gripL.position.set(0.42, 1.25, 0.22);
        gripL.rotation.x = Math.PI / 2;
        gripL.material = rubberMaterial;
        gripL.parent = mainContainer;

        const gripR = BABYLON.MeshBuilder.CreateCylinder("gripR", {height: 0.08, diameter: 0.035}, scene);
        gripR.position.set(0.42, 1.25, -0.22);
        gripR.rotation.x = Math.PI / 2;
        gripR.material = rubberMaterial;
        gripR.parent = mainContainer;

        // Brake Lever highlights
        const brakeAccent = BABYLON.MeshBuilder.CreateBox("brakeAccent", {height: 0.02, width: 0.02, depth: 0.2}, scene);
        brakeAccent.position.set(0.44, 1.25, 0);
        brakeAccent.material = neonBlueMaterial;
        brakeAccent.parent = mainContainer;

        // 4. Seat post and Saddle (Adjustable height)
        const seatPost = BABYLON.MeshBuilder.CreateCylinder("seatPost", {height: 0.4, diameter: 0.035}, scene);
        seatPost.position.set(-0.25, 0.85, 0);
        seatPost.rotation.z = -Math.PI / 16;
        seatPost.material = steelMaterial;
        seatPost.parent = mainContainer;

        const saddle = BABYLON.MeshBuilder.CreateBox("saddle", {height: 0.06, width: 0.25, depth: 0.16}, scene);
        saddle.position.set(-0.25, 1.03, 0);
        saddle.rotation.z = Math.PI / 40;
        saddle.material = rubberMaterial;
        saddle.parent = mainContainer;

        // 5. Headlamp (Controlled dynamically by bike headlight light_status telemetry)
        const headlightHousing = BABYLON.MeshBuilder.CreateCylinder("lightHousing", {height: 0.12, diameter: 0.06}, scene);
        headlightHousing.position.set(0.53, 1.05, 0);
        headlightHousing.rotation.z = Math.PI / 2.3;
        headlightHousing.material = carbonMaterial;
        headlightHousing.parent = mainContainer;

        const headlightBulb = BABYLON.MeshBuilder.CreatePlane("lightBulb", {size: 0.055}, scene);
        headlightBulb.position.set(0.59, 1.025, 0);
        headlightBulb.rotation.y = Math.PI / 2;
        headlightGlowMat = new BABYLON.StandardMaterial("headlightGlowMat", scene);
        headlightGlowMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
        headlightGlowMat.emissiveColor = new BABYLON.Color3(0, 0, 0); // Off initially
        headlightBulb.material = headlightGlowMat;
        headlightBulb.parent = mainContainer;

        // Volumetric Light Beam
        headlightBeam = new BABYLON.SpotLight(
            "headlightBeam", 
            new BABYLON.Vector3(0.6, 1.0, 0), 
            new BABYLON.Vector3(1, -0.4, 0), 
            Math.PI / 3, 
            2, 
            scene
        );
        headlightBeam.intensity = 0; // Off initially
        headlightBeam.diffuse = new BABYLON.Color3(0.85, 0.95, 1.0);
        headlightBeam.specular = new BABYLON.Color3(1, 1, 1);
        headlightBeam.range = 7;
        headlightBeam.parent = mainContainer;

        // 6. eBike Console Screen (The Interactive GUI platform in the steering stem neck area)
        consoleScreenMesh = BABYLON.MeshBuilder.CreateBox("ConsoleScreenMesh", {
            height: 0.1, 
            width: 0.12, 
            depth: 0.12
        }, scene);
        consoleScreenMesh.position.set(0.42, 1.25, 0);
        consoleScreenMesh.rotation.z = Math.PI / 6; // angled nicely toward screen
        consoleScreenMesh.parent = mainContainer;

        const screenFace = BABYLON.MeshBuilder.CreatePlane("ConsoleScreenFace", {size: 0.07}, scene);
        screenFace.position.set(0.35, 1.155, 0);
        screenFace.rotation.y = Math.PI / 2;
        screenFace.rotation.z = Math.PI / 3.4; // faces rider
        screenFace.parent = mainContainer;

        // Apply Advanced Dynamic Texture directly directly onto the Console Mesh surface (digital-twin HUD!)
        setupConsoleGui(screenFace);
    }

    // Advanced dynamic texture (GUI) directly projected onto surface of the console
    function setupConsoleGui(mesh) {
        // Create full resolution dynamic texture mapping
        consoleAdtTexture = BABYLON.GUI.AdvancedDynamicTexture.CreateForMesh(mesh, 512, 512);
        
        // Base container
        consoleAdtContainer = new BABYLON.GUI.StackPanel();
        consoleAdtContainer.width = "100%";
        consoleAdtContainer.height = "100%";
        consoleAdtContainer.background = "rgba(7, 10, 18, 0.95)";
        consoleAdtContainer.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_CENTER;
        consoleAdtContainer.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_CENTER;
        consoleAdtTexture.addControl(consoleAdtContainer);

        // Title ebike logo
        const logo = new BABYLON.GUI.TextBlock();
        logo.text = "DYU INTELLIGENT";
        logo.color = "#3b82f6";
        logo.fontFamily = "Share Tech Mono";
        logo.fontSize = 24;
        logo.height = "50px";
        logo.marginTop = "20px";
        consoleAdtContainer.addControl(logo);

        // Speed Display Panel
        const speedValue = new BABYLON.GUI.TextBlock("consoleSpeedValue");
        speedValue.text = "0.0";
        speedValue.color = "#ffffff";
        speedValue.fontFamily = "Share Tech Mono";
        speedValue.fontSize = 100;
        speedValue.fontWeight = "bold";
        speedValue.height = "120px";
        consoleAdtContainer.addControl(speedValue);

        const speedUnits = new BABYLON.GUI.TextBlock();
        speedUnits.text = "KM/H";
        speedUnits.color = "#adb6c4";
        speedUnits.fontFamily = "Space Grotesk";
        speedUnits.fontSize = 20;
        speedUnits.height = "35px";
        consoleAdtContainer.addControl(speedUnits);

        // Divider
        const divider = new BABYLON.GUI.Rectangle();
        divider.height = "2px";
        divider.width = "75%";
        divider.background = "#223147";
        divider.borderWidth = 0;
        divider.marginTop = "10px";
        consoleAdtContainer.addControl(divider);

        // Battery percent & light state bar
        const batteryLine = new BABYLON.GUI.TextBlock("consoleBatteryValue");
        batteryLine.text = "BAT: 100% | LED: OFF";
        batteryLine.color = "#10b981";
        batteryLine.fontFamily = "Share Tech Mono";
        batteryLine.fontSize = 26;
        batteryLine.height = "55px";
        batteryLine.marginTop = "20px";
        consoleAdtContainer.addControl(batteryLine);

        // System Diagnostic Indicator
        const systemLog = new BABYLON.GUI.TextBlock("consoleSystemLog");
        systemLog.text = "SYS: OK - WALKING";
        systemLog.color = "#60a5fa";
        systemLog.fontFamily = "Share Tech Mono";
        systemLog.fontSize = 22;
        systemLog.height = "45px";
        consoleAdtContainer.addControl(systemLog);
    }

    // Dynamic state-driven re-render triggers (Observers) to update 3D properties based on Bluetooth stream
    function update3DDigitalTwin(telemetry) {
        // 1. Update Headlight emissive glow and directional SpotLight projection
        if (headlightBeam && headlightGlowMat) {
            if (telemetry.lights) {
                // Lights ON: emit heavy bluish volumetric ray & material glow
                headlightBeam.intensity = 4.5;
                headlightGlowMat.emissiveColor = new BABYLON.Color3(0.5, 0.8, 1.0);
                headlightGlowMat.diffuseColor = new BABYLON.Color3(0.8, 0.95, 1.0);
            } else {
                // Lights OFF
                headlightBeam.intensity = 0;
                headlightGlowMat.emissiveColor = new BABYLON.Color3(0, 0, 0);
                headlightGlowMat.diffuseColor = new BABYLON.Color3(0.1, 0.1, 0.1);
            }
        }

        // 2. Rotate tyres proportional to live wheel Speed (to establish real-time active physical mimicry)
        scene.onBeforeRenderObservable.addOnce(() => {
            if (wheels.length > 0 && telemetry.speed > 0) {
                // Convert km/h into rotation velocity increment delta
                const rotationalSpeed = (telemetry.speed * 0.05); // scaling constant for aesthetic visual matching
                wheels.forEach(wheelNode => {
                    wheelNode.rotate(BABYLON.Axis.Z, rotationalSpeed);
                });
            }
        });

        // 3. Update Advanced Dynamic Texture (console projection HUD)
        if (consoleAdtTexture) {
            const consoleSpeedValue = consoleAdtTexture.getControlByName("consoleSpeedValue");
            const consoleBatteryValue = consoleAdtTexture.getControlByName("consoleBatteryValue");
            const consoleSystemLog = consoleAdtTexture.getControlByName("consoleSystemLog");

            if (consoleSpeedValue) {
                consoleSpeedValue.text = telemetry.speed.toFixed(1);
            }
            if (consoleBatteryValue) {
                consoleBatteryValue.text = `BAT: ${telemetry.battery}% | LED: ${telemetry.lights ? 'ON' : 'OFF'}`;
                // Color states
                if (telemetry.battery < 20) {
                    consoleBatteryValue.color = "#ef4444"; // Warning Red
                } else if (telemetry.battery < 50) {
                    consoleBatteryValue.color = "#f59e0b"; // Warning Orange
                } else {
                    consoleBatteryValue.color = "#10b981"; // Safe Green
                }
            }
            if (consoleSystemLog) {
                if (telemetry.errorCode && telemetry.errorCode !== "NONE") {
                    consoleSystemLog.text = `ERR: ${telemetry.errorCode}`;
                    consoleSystemLog.color = "#ef4444";
                } else {
                    consoleSystemLog.text = telemetry.speed > 0 ? "SYS: CRUISING" : "SYS: READY";
                    consoleSystemLog.color = "#3b82f6";
                }
            }
        }

        // Trigger scene repaint instantly
        scene.render();
    }

    // STATE-DRIVEN CAMERA ANIMATION: The "Neck Zoom" focus transition
    function triggerNeckZoom() {
        if (!camera) return;
        
        logToConsole("Engaging pairing process. Invoking 'The Neck Zoom' transition camera layout.", "ble");
        
        // Define animation frames (Targeting neck console mesh coordinates: 0.42, 1.25, 0)
        const frameRate = 30;
        
        // Animate alpha target
        const animAlpha = new BABYLON.Animation(
            "camAlphaAnim", 
            "alpha", 
            frameRate, 
            BABYLON.Animation.ANIMATIONTYPE_FLOAT, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        const alphaKeys = [
            { frame: 0, value: camera.alpha },
            { frame: 60, value: -Math.PI / 1.7 } // Sweet angle facing stem screen
        ];
        animAlpha.setKeys(alphaKeys);

        // Animate beta target
        const animBeta = new BABYLON.Animation(
            "camBetaAnim", 
            "beta", 
            frameRate, 
            BABYLON.Animation.ANIMATIONTYPE_FLOAT, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        const betaKeys = [
            { frame: 0, value: camera.beta },
            { frame: 60, value: Math.PI / 2.8 } // Tilted slightly down directly into console screen
        ];
        animBeta.setKeys(betaKeys);

        // Animate Radius (Zoom-in from 3.5 down to 1.1 for precise dash readings)
        const animRadius = new BABYLON.Animation(
            "camRadiusAnim", 
            "radius", 
            frameRate, 
            BABYLON.Animation.ANIMATIONTYPE_FLOAT, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        const radiusKeys = [
            { frame: 0, value: camera.radius },
            { frame: 60, value: 1.1 }
        ];
        animRadius.setKeys(radiusKeys);

        // Animate Camera target position vector tracking (Moving focus up to eBike control neck)
        const animTarget = new BABYLON.Animation(
            "camTargetAnim", 
            "target", 
            frameRate, 
            BABYLON.Animation.ANIMATIONTYPE_VECTOR3, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        const targetKeys = [
            { frame: 0, value: camera.target },
            { frame: 60, value: new BABYLON.Vector3(0.35, 1.15, 0) } // Exact neck stem and panel center coordinates!
        ];
        animTarget.setKeys(targetKeys);

        // Link animation properties to camera node
        scene.beginDirectAnimation(camera, [animAlpha, animBeta, animRadius, animTarget], 0, 60, false, 1.0, () => {
            logToConsole("The Neck Zoom completed. Digital console fully centered with telemetry overlay.", "success");
        });
    }

    // Dynamic Camera shortcuts
    function transitionCamera(preset) {
        if (!camera) return;
        
        let targetAlpha = camera.alpha;
        let targetBeta = camera.beta;
        let targetRadius = camera.radius;
        let targetPosition = camera.target.clone();

        switch (preset) {
            case 'full':
                targetAlpha = -Math.PI / 1.8;
                targetBeta = Math.PI / 2.1;
                targetRadius = 3.5;
                targetPosition = new BABYLON.Vector3(0, 0.6, 0);
                logToConsole("Panning camera to full chassis perspective", "info");
                break;
            case 'console':
                targetAlpha = -Math.PI / 1.7;
                targetBeta = Math.PI / 2.8;
                targetRadius = 1.1;
                targetPosition = new BABYLON.Vector3(0.35, 1.15, 0);
                logToConsole("Locking camera to dashboard console", "info");
                break;
            case 'front':
                targetAlpha = -Math.PI / 4;
                targetBeta = Math.PI / 2.0;
                targetRadius = 1.8;
                targetPosition = new BABYLON.Vector3(0.55, 0.9, 0);
                logToConsole("Locking camera to LED headlight assembly", "info");
                break;
        }

        BABYLON.Animation.CreateAndStartAnimation(
            "camPresetAlpha", camera, "alpha", 30, 45, camera.alpha, targetAlpha, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        BABYLON.Animation.CreateAndStartAnimation(
            "camPresetBeta", camera, "beta", 30, 45, camera.beta, targetBeta, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        BABYLON.Animation.CreateAndStartAnimation(
            "camPresetRad", camera, "radius", 30, 45, camera.radius, targetRadius, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        BABYLON.Animation.CreateAndStartAnimation(
            "camPresetTarg", camera, "target", 30, 45, camera.target, targetPosition, 
            BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
    }

    // Core Bluetooth: Connect using Web Bluetooth API to filtering "P6-BT-PCB" ebike module
    async function connectBluetooth() {
        logToConsole("Requesting Web Bluetooth discovery on device registry...", "info");
        
        // Safety Fallback for Android WebViews / browsers without direct navigator.bluetooth support
        if (!navigator.bluetooth) {
            logToConsole("Web Bluetooth API is not natively supported in this runtime client.", "error");
            
            // Check for Native Android bridge fallback
            if (window.AndroidBluetoothBridge) {
                logToConsole("Found custom Android Native Bluetooth Bridge. Initializing native scan proxy...", "ble");
                window.AndroidBluetoothBridge.startDeviceScan();
                return;
            } else {
                logToConsole("Please toggle 'Safety Simulation Mode' to inspect live interactive twin responses in this browser container.", "warn");
                return;
            }
        }

        try {
            logToConsole("Opening BLE prompt filter: name 'P6-BT-PCB'...", "ble");
            
            bleDevice = await navigator.bluetooth.requestDevice({
                filters: [
                    { name: 'P6-BT-PCB' }
                ],
                optionalServices: [BLE_SERVICE_UUID]
            });

            logToConsole(`Successfully paired to: ${bleDevice.name} (${bleDevice.id})`, "success");
            
            // Handle disconnection hooks
            bleDevice.addEventListener('gattserverdisconnected', onBluetoothDisconnected);

            logToConsole("Opening remote GATT pipe...", "info");
            const server = await bleDevice.gatt.connect();

            logToConsole("Requesting Serial Serialisation service...", "info");
            const service = await server.getPrimaryService(BLE_SERVICE_UUID);

            logToConsole("Locating hardware telemetry descriptor characteristic...", "info");
            bleCharacteristic = await service.getCharacteristic(BLE_CHAR_UUID);

            // Subscribe to notifications
            logToConsole("Subscribing to asynchronous serial value changed notifications...", "ble");
            await bleCharacteristic.startNotifications();
            bleCharacteristic.addEventListener('characteristicvaluechanged', handleCharacteristicNotification);
            
            // Trigger connection status
            onBluetoothConnected();

        } catch (error) {
            logToConsole(`BLE Error Connection Sequence Failed: ${error.message}`, "error");
            onBluetoothDisconnected();
        }
    }

    // Bluetooth Disconnection callback
    function onBluetoothDisconnected() {
        connectionStatusBadge.className = "glass-panel rounded-lg px-4 py-2 pointer-events-auto flex items-center gap-2 text-sm bg-red-950/20 border-red-500/20 text-red-400";
        statusDot.className = "w-2 h-2 rounded-full bg-red-500";
        statusText.innerText = "DISCONNECTED";
        
        logToConsole("Web Bluetooth connection severed.", "error");
        
        currentTelemetry.speed = 0.0;
        currentTelemetry.lights = false;
        currentTelemetry.errorCode = "NONE";
        updateTelemetryUI();
        update3DDigitalTwin(currentTelemetry);
    }

    // Bluetooth Connection callback
    function onBluetoothConnected() {
        connectionStatusBadge.className = "glass-panel rounded-lg px-4 py-2 pointer-events-auto flex items-center gap-2 text-sm bg-emerald-950/20 border-emerald-500/20 text-emerald-400";
        statusDot.className = "w-2 h-2 rounded-full bg-emerald-500 animate-pulse";
        statusText.innerText = "CONNECTED";
        
        logToConsole("eBike Digital Twin Linked to live GATT telemetry pipe!", "success");
        
        // Invoke dynamic zoom transition trigger
        triggerNeckZoom();
    }

    // Parser: Parse raw characteristic stream of DYU telemetry byte packets
    // Bytes spec format:
    // Byte[0] = Speed (Packed as direct raw display multiplier, e.g. 24 = 2.4 km/h or 240 = 24.0 km/h depending on scale, let's treat it as scale divide by 10)
    // Byte[1] = Battery percentage integer (0 - 100)
    // Byte[2] = Light Status byte (0 = Off, 1 = On)
    // Byte[3] = System Error condition codes (0x00=No, 0x06=Motor, 0x02=Throttle, 0x01=Brakes)
    function handleCharacteristicNotification(event) {
        const rawBuffer = event.target.value.buffer;
        const bytes = new Uint8Array(rawBuffer);
        
        parseTelemetryBytes(bytes);
    }

    function parseTelemetryBytes(bytes) {
        if (bytes.length < 4) {
            logToConsole("Malformed Bluetooth Telemetry Buffer received. Packet too short.", "warn");
            return;
        }

        // Decoded telemetry parameters
        const speedVal = bytes[0] / 10.0; // scale
        const batVal = bytes[1];
        const lightsVal = bytes[2] === 1;
        
        let errorString = "NONE";
        if (bytes[3] === 0x06) errorString = "E06 - MOTOR";
        if (bytes[3] === 0x02) errorString = "E02 - THROTTLE";
        if (bytes[3] === 0x01) errorString = "E01 - BRAKES";

        currentTelemetry.speed = speedVal;
        currentTelemetry.battery = Math.min(100, Math.max(0, batVal));
        currentTelemetry.lights = lightsVal;
        currentTelemetry.errorCode = errorString;
        currentTelemetry.rawBytes = bytes;

        // Log Packet decoder contents
        const hexStream = Array.from(bytes).map(b => '0x' + b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
        logToConsole(`PACKET RECEIVED // BYTES: [${hexStream}]`, "info");
        logToConsole(`Parsed data: ${speedVal.toFixed(1)} km/h, Bat ${batVal}%, Lights ${lightsVal ? 'ON':'OFF'}, Err is ${errorString}`, "info");

        // UI & 3D Repaint update
        updateTelemetryUI();
        update3DDigitalTwin(currentTelemetry);
    }

    // Update Telemetry overlays
    function updateTelemetryUI() {
        liveSpeed.innerText = currentTelemetry.speed.toFixed(1);
        liveBattery.innerText = `${currentTelemetry.battery}%`;
        liveLights.innerText = currentTelemetry.lights ? 'ON' : 'OFF';
        liveErrors.innerText = currentTelemetry.errorCode;

        // Visual alerts
        if (currentTelemetry.errorCode !== "NONE") {
            liveErrors.className = "block text-lg font-bold text-red-500 animate-pulse";
        } else {
            liveErrors.className = "block text-lg font-bold text-emerald-500";
        }

        if (currentTelemetry.lights) {
            liveLights.className = "block text-lg font-bold text-blue-400";
        } else {
            liveLights.className = "block text-lg font-bold text-gray-500";
        }
    }

    // SAFETY SIMULATION NODE CONTROLS
    simModeCheckbox.addEventListener('change', (e) => {
        if (e.target.checked) {
            simPanel.classList.remove('hidden');
            safetyWarningPill.classList.remove('hidden');
            logToConsole("Virtual digital telemetry mode activated.", "warn");
            
            // Auto connect to virtual simulation ebike to demonstrate animations
            onBluetoothConnected();
            simulateTelemetryUpdate();
        } else {
            simPanel.classList.add('hidden');
            safetyWarningPill.classList.add('hidden');
            logToConsole("Virtual digital telemetry mode deactivated.", "info");
            onBluetoothDisconnected();
        }
    });

    function simulateTelemetryUpdate() {
        if (!simModeCheckbox.checked) return;

        const speed = parseFloat(sliderSpeed.value);
        const battery = parseInt(sliderBattery.value);
        const lights = currentTelemetry.lights;
        const errByte = currentTelemetry.errorCode === "E06 - MOTOR" ? 0x06 : 0x00;

        // Pack simulation telemetry stream bytes
        const simBytes = new Uint8Array([
            Math.round(speed * 10), // byte 0 (speed scaled by 10)
            battery,                // byte 1 (battery status)
            lights ? 1 : 0,         // byte 2 (light status status)
            errByte                 // byte 3 (error configuration code)
        ]);

        parseTelemetryBytes(simBytes);
    }

    sliderSpeed.addEventListener('input', () => {
        valSimSpeed.innerText = `${parseFloat(sliderSpeed.value).toFixed(1)} km/h`;
        simulateTelemetryUpdate();
    });

    sliderBattery.addEventListener('input', () => {
        valSimBat.innerText = `${sliderBattery.value}%`;
        simulateTelemetryUpdate();
    });

    btnHeadlightToggle.addEventListener('click', () => {
        currentTelemetry.lights = !currentTelemetry.lights;
        simulateTelemetryUpdate();
    });

    btnErrorTrigger.addEventListener('click', () => {
        if (currentTelemetry.errorCode === "E06 - MOTOR") {
            currentTelemetry.errorCode = "NONE";
            btnErrorTrigger.innerText = "Code E06 (Motor)";
        } else {
            currentTelemetry.errorCode = "E06 - MOTOR";
            btnErrorTrigger.innerText = "Clear Error Code";
        }
        simulateTelemetryUpdate();
    });

    // Expose Android Native Bluetooth Callback API globally to receive data from ComponentActivity
    window.onAndroidBluetoothData = function(b0, b1, b2, b3) {
        logToConsole(`[Android Bridge Packet Received] -> [${b0}, ${b1}, ${b2}, ${b3}]`, "ble");
        
        // Emulate web notification handler
        const simulatedBytes = new Uint8Array([b0, b1, b2, b3]);
        parseTelemetryBytes(simulatedBytes);

        if (statusText.innerText !== "CONNECTED") {
            onBluetoothConnected();
        }
    };

    // Register Button connects
    btnConnectBle.addEventListener('click', connectBluetooth);

    // Register View Adjusters
    btnCamFull.addEventListener('click', () => transitionCamera('full'));
    btnCamConsole.addEventListener('click', () => transitionCamera('console'));
    btnCamFront.addEventListener('click', () => transitionCamera('front'));

    // Initialize 3D Engine Frame Loop
    try {
        engine = new BABYLON.Engine(canvas, true);
        scene = createScene();
        
        engine.runRenderLoop(() => {
            scene.render();
        });

        // Window Resizing Handlers
        window.addEventListener('resize', () => {
            engine.resize();
        });

        logToConsole("Babylon.js 3D Viewport successfully compiled.", "success");
        logToConsole("Ready for Bluetooth eBike discovery pipeline.", "info");

    } catch (e) {
        logToConsole(`WebGL Engine initialization failed: ${e.message}`, "error");
    }
});
