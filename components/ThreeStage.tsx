import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RiggingData } from '../types';

declare global {
  interface Window {
    FaceMesh: any;
    Camera: any;
  }
}

interface ThreeStageProps {
  riggingData: RiggingData;
  onStatsUpdate: (confidence: number) => void;
}

// Standard MediaPipe Face Mesh Triangulation (Indices)
// A subset of the full tessellation to ensure a solid mask without ears/neck artifacts.
const FACE_INDICES = [
  127, 34, 139, 11, 0, 37, 232, 231, 120, 72, 37, 39, 128, 121, 47, 232, 120, 231,
  233, 232, 128, 121, 128, 233, 230, 229, 118, 228, 31, 229, 31, 228, 226, 119, 225, 31,
  117, 224, 223, 118, 117, 223, 119, 31, 225, 46, 224, 117, 46, 117, 118, 35, 111, 117,
  111, 118, 119, 111, 119, 120, 116, 47, 121, 116, 121, 128, 122, 116, 128, 116, 120, 47,
  128, 233, 231, 128, 231, 120, 120, 119, 47, 120, 47, 232, 34, 127, 162, 127, 234, 93,
  132, 58, 172, 172, 136, 150, 150, 149, 176, 148, 152, 377, 152, 148, 176, 140, 171, 175,
  175, 199, 152, 152, 199, 200, 171, 140, 208, 208, 199, 175, 200, 199, 208, 201, 208, 32,
  200, 208, 201, 199, 428, 200, 200, 18, 17, 17, 13, 14, 14, 15, 16, 16, 302, 303,
  303, 304, 305, 305, 306, 307, 307, 308, 317, 317, 16, 15, 15, 14, 317, 317, 318, 319,
  319, 320, 321, 321, 15, 317, 314, 314, 17, 18, 18, 313, 314, 313, 18, 83, 83, 18, 313,
  13, 312, 311, 311, 310, 415, 415, 308, 324, 324, 318, 319, 319, 325, 307, 307, 325, 319,
  320, 325, 360, 360, 321, 320, 321, 360, 279, 279, 321, 317, 317, 14, 87, 87, 317, 318,
  324, 318, 317, 317, 87, 178, 178, 88, 317, 317, 324, 308, 80, 81, 82, 82, 13, 312,
  312, 13, 17, 17, 87, 14, 14, 87, 178, 178, 14, 15, 15, 178, 88, 88, 178, 96, 96, 178, 95,
  88, 95, 317, 317, 95, 279, 306, 307, 325, 325, 319, 307, 307, 306, 292, 292, 325, 307,
  291, 306, 292, 415, 310, 309, 309, 308, 307, 307, 306, 61, 61, 146, 91, 91, 181, 84,
  84, 17, 18, 18, 200, 428, 428, 199, 201, 201, 199, 208, 32, 208, 201, 256, 145, 144,
  144, 163, 7, 7, 33, 246, 246, 161, 160, 160, 159, 158, 158, 157, 173, 173, 133, 155,
  154, 153, 145, 145, 159, 160, 160, 161, 145, 145, 153, 154, 163, 144, 145, 145, 154, 155,
  33, 7, 163, 163, 154, 155, 155, 133, 246, 246, 33, 247, 247, 33, 163, 163, 144, 145,
  153, 154, 163, 163, 7, 33, 33, 246, 161, 161, 160, 159, 159, 158, 157, 157, 173, 133,
  133, 155, 154, 154, 153, 145, 159, 145, 153, 153, 154, 154, 145, 159, 159, 145, 160,
  160, 145, 161, 161, 246, 33, 33, 247, 246, 246, 133, 173, 173, 157, 158, 158, 159, 145,
  153, 158, 159, 153, 157, 158, 153, 153, 155, 133, 133, 173, 157, 154, 155, 153, 153, 157, 154
];

export const ThreeStage: React.FC<ThreeStageProps> = ({ riggingData, onStatsUpdate }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  
  // Track if we've initialized UVs
  const isUVInitialized = useRef(false);

  // Define the Canonical Landmark Indices for our 6 Anchors
  // These are the indices in the 468-point Face Mesh that correspond to the user's pins.
  const ANCHOR_INDICES = {
    leftEye: 33,
    rightEye: 263,
    noseTip: 1,
    mouthCenter: 13,
    chin: 152,
    forehead: 10
  };

  useEffect(() => {
    if (!containerRef.current || !canvasRef.current || !videoRef.current) return;

    // --- 1. SETUP THREE.JS SCENE ---
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    const scene = new THREE.Scene();
    
    // Use a tighter FOV to match portrait webcam views
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.z = 2.0; 

    const renderer = new THREE.WebGLRenderer({ 
        canvas: canvasRef.current, 
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);

    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;

    // --- 2. CREATE FACE MESH GEOMETRY ---
    // We create a BufferGeometry with 468 vertices.
    const geometry = new THREE.BufferGeometry();
    const vertexCount = 468;
    
    // Positions (Updated every frame)
    const positions = new Float32Array(vertexCount * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    
    // UVs (Calculated ONCE based on rigging)
    const uvs = new Float32Array(vertexCount * 2);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    
    // Indices (Topology)
    geometry.setIndex(FACE_INDICES);

    // --- 3. MATERIAL & TEXTURE ---
    const textureLoader = new THREE.TextureLoader();
    const texture = textureLoader.load(riggingData.rawImage);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; // Important for FaceMesh UV mapping

    // High fidelity basic material (unlit) so the image pops
    const material = new THREE.MeshBasicMaterial({ 
        map: texture,
        side: THREE.DoubleSide,
        transparent: true,
        depthTest: false // Allow it to sit on top of everything
    });

    const mesh = new THREE.Mesh(geometry, material);
    
    // Slight adjustment to flip coordinate system if needed
    // MediaPipe uses top-left 0,0. Three.js uses center.
    mesh.rotation.x = Math.PI; 
    mesh.rotation.z = Math.PI; 

    scene.add(mesh);
    meshRef.current = mesh;

    // --- 4. BIO-RIGGING (Inverse Distance Weighting) ---
    // This function calculates the static UVs for the whole face based on the 6 anchor points
    const calculateRiggedUVs = (canonicalLandmarks: {x: number, y: number, z: number}[]) => {
        if (isUVInitialized.current) return;

        const anchors = [
            { id: ANCHOR_INDICES.leftEye, pos: riggingData.leftEye },
            { id: ANCHOR_INDICES.rightEye, pos: riggingData.rightEye },
            { id: ANCHOR_INDICES.noseTip, pos: riggingData.noseTip },
            { id: ANCHOR_INDICES.mouthCenter, pos: riggingData.mouthCenter },
            { id: ANCHOR_INDICES.chin, pos: riggingData.chin },
            { id: ANCHOR_INDICES.forehead, pos: riggingData.forehead }
        ];

        const uvAttribute = mesh.geometry.attributes.uv;

        // For every vertex in the 468-point mesh...
        for (let i = 0; i < vertexCount; i++) {
            const vertexPos = canonicalLandmarks[i];
            
            let weightSum = 0;
            let weightedU = 0;
            let weightedV = 0;

            // Calculate influence of each anchor point
            anchors.forEach(anchor => {
                const anchorPos3D = canonicalLandmarks[anchor.id];
                
                // Euclidean distance in Canonical 3D space
                const dist = Math.sqrt(
                    Math.pow(vertexPos.x - anchorPos3D.x, 2) + 
                    Math.pow(vertexPos.y - anchorPos3D.y, 2) + 
                    Math.pow(vertexPos.z - anchorPos3D.z, 2)
                );

                // Inverse Distance Weighting (Power 2.5 for organic falloff)
                const weight = 1.0 / (Math.pow(dist, 2.5) + 0.00001);

                weightedU += anchor.pos.x * weight;
                weightedV += anchor.pos.y * weight;
                weightSum += weight;
            });

            // Normalize weights
            const finalU = weightedU / weightSum;
            const finalV = weightedV / weightSum;

            uvAttribute.setXY(i, finalU, finalV);
        }

        uvAttribute.needsUpdate = true;
        isUVInitialized.current = true;
    };


    // --- 5. MEDIAPIPE LOOP ---
    const onResults = (results: any) => {
      if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        const landmarks = results.multiFaceLandmarks[0];
        onStatsUpdate(1.0);
        
        // If first frame, rig the UVs using this geometry as the "Canonical" shape
        if (!isUVInitialized.current) {
            calculateRiggedUVs(landmarks);
        }

        if (meshRef.current) {
            const positions = meshRef.current.geometry.attributes.position;
            
            // Map 468 landmarks to mesh vertices
            for (let i = 0; i < landmarks.length; i++) {
                const lm = landmarks[i];
                // Convert normalized (0..1) to World Units
                // Center is roughly 0.5, 0.5. 
                // We scale by aspect ratio to preserve face shape.
                const x = (lm.x - 0.5) * 2.5; // Scale X
                const y = (lm.y - 0.5) * 2.5; // Scale Y
                const z = -lm.z * 2.5;        // Scale Z (Depth)
                
                positions.setXYZ(i, x, y, z);
            }
            positions.needsUpdate = true;
        }

      } else {
        onStatsUpdate(0);
      }
    };

    const faceMesh = new window.FaceMesh({locateFile: (file: string) => {
      return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
    }});

    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: true,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    faceMesh.onResults(onResults);

    const cameraUtils = new window.Camera(videoRef.current, {
      onFrame: async () => {
        if (videoRef.current) await faceMesh.send({image: videoRef.current});
      },
      width: 640,
      height: 480
    });
    cameraUtils.start();

    // Render Loop
    const animate = () => {
      requestAnimationFrame(animate);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cameraUtils.stop();
      faceMesh.close();
      renderer.dispose();
      geometry.dispose();
    };
  }, [riggingData]);

  return (
    <div className="relative w-full h-full bg-black overflow-hidden">
      {/* Hidden processing video */}
      <video 
        ref={videoRef} 
        className="absolute top-0 left-0 w-px h-px opacity-0" 
        playsInline 
        muted
      />
      
      {/* 3D Viewport */}
      <div ref={containerRef} className="w-full h-full flex items-center justify-center">
        <canvas ref={canvasRef} className="block w-full h-full object-contain" />
      </div>
      
      <div className="absolute bottom-8 left-8 text-neon-green/50 text-[10px] font-mono pointer-events-none">
          <div>MODE: 3D_TOPO_WRAP</div>
          <div>MESH: 468 VERTICES</div>
      </div>
    </div>
  );
};
