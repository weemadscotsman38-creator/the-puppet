import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RiggingData, RenderSettings } from '../types';

declare global {
  interface Window {
    FaceMesh: any;
    Camera: any;
  }
}

interface ThreeStageProps {
  riggingData: RiggingData;
  settings: RenderSettings;
  onStatsUpdate: (confidence: number) => void;
}

// --- CORE COMPONENT ---
export const ThreeStage: React.FC<ThreeStageProps> = ({ riggingData, settings, onStatsUpdate }) => {
  // DOM Refs
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Three.js Refs
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const mainMeshRef = useRef<THREE.Mesh | null>(null);
  const wireframeMeshRef = useRef<THREE.Mesh | null>(null);
  const pointsMeshRef = useRef<THREE.Points | null>(null);
  
  // Logic Refs
  const isUVInitialized = useRef(false);

  // 1. VISUAL SETTINGS EFFECT (Lightweight updates)
  useEffect(() => {
    if (mainMeshRef.current) {
        const mat = mainMeshRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = settings.opacity;
    }
    if (wireframeMeshRef.current) {
        wireframeMeshRef.current.visible = settings.showWireframe;
    }
    if (pointsMeshRef.current) {
        pointsMeshRef.current.visible = settings.showPoints;
    }
  }, [settings]);

  // 2. SCENE INITIALIZATION & MEDIAPIPE LOOP (Heavy init)
  useEffect(() => {
    // Strict null checks to prevent spaghetti failures
    if (!containerRef.current || !canvasRef.current || !videoRef.current) {
        console.warn("ThreeStage: DOM elements not ready.");
        return;
    }

    // --- SETUP SCENE ---
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    const scene = new THREE.Scene();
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
    rendererRef.current = renderer;

    // --- BUILD MESHES ---
    const geometry = createFaceGeometry(); // Helper function below
    
    // Main Texture Mesh
    const texture = new THREE.TextureLoader().load(riggingData.rawImage);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;

    const mainMaterial = new THREE.MeshBasicMaterial({ 
        map: texture,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: settings.opacity,
        depthTest: true,
        depthWrite: true,
    });
    const mainMesh = new THREE.Mesh(geometry, mainMaterial);
    setupMeshOrientation(mainMesh);
    scene.add(mainMesh);
    mainMeshRef.current = mainMesh;

    // Wireframe Mesh
    const wireframeMesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        color: 0x00ff41,
        wireframe: true,
        transparent: true,
        opacity: 0.3,
        depthTest: false
    }));
    setupMeshOrientation(wireframeMesh);
    wireframeMesh.scale.setScalar(1.01); // Prevent z-fighting
    wireframeMesh.visible = settings.showWireframe;
    scene.add(wireframeMesh);
    wireframeMeshRef.current = wireframeMesh;

    // Points Mesh
    const pointsMesh = new THREE.Points(geometry, new THREE.PointsMaterial({
        color: 0x00f3ff,
        size: 0.02,
        transparent: true,
        opacity: 0.6,
        depthTest: false
    }));
    setupMeshOrientation(pointsMesh);
    pointsMesh.visible = settings.showPoints;
    scene.add(pointsMesh);
    pointsMeshRef.current = pointsMesh;

    // --- UV MAPPING FUNCTION ---
    const applyRiggedUVs = (landmarks: {x: number, y: number, z: number}[]) => {
        if (isUVInitialized.current) return;
        
        const uvAttribute = geometry.attributes.uv;
        const positions = landmarks; // MediaPipe landmarks are effectively the canonical pose here
        const vertexCount = 468;

        // Semantic anchors from RiggingData (Image space) and Mesh (3D space)
        const anchors = getAnchors(riggingData, positions);

        for (let i = 0; i < vertexCount; i++) {
            const p = positions[i];
            
            // Attempt Barycentric Lock first (High precision)
            const lockedUV = tryBarycentricLock(p, anchors);
            
            if (lockedUV) {
                uvAttribute.setXY(i, lockedUV.x, lockedUV.y);
            } else {
                // Fallback to IDW (Smooth falloff)
                const smoothUV = calculateIDW(p, anchors);
                uvAttribute.setXY(i, smoothUV.x, smoothUV.y);
            }
        }
        uvAttribute.needsUpdate = true;
        isUVInitialized.current = true;
        console.log("CANN.ON.AI // NEURAL RIG LOCKED");
    };

    // --- MEDIAPIPE HANDLER ---
    const onResults = (results: any) => {
      if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        const landmarks = results.multiFaceLandmarks[0];
        onStatsUpdate(1.0);
        
        // Lock UVs on first valid frame
        if (!isUVInitialized.current) {
            applyRiggedUVs(landmarks);
        }

        // Update Vertex Positions
        const positions = geometry.attributes.position;
        for (let i = 0; i < landmarks.length; i++) {
            const lm = landmarks[i];
            // Scale and center the face
            const x = (lm.x - 0.5) * 3.0; 
            const y = (lm.y - 0.5) * 2.5; 
            const z = -lm.z * 2.5;        
            positions.setXYZ(i, x, y, z);
        }
        positions.needsUpdate = true;
        geometry.computeBoundingSphere();

      } else {
        onStatsUpdate(0);
      }
    };

    // --- START LOOP ---
    // Double check window objects
    if(!window.FaceMesh || !window.Camera) {
         console.error("MediaPipe libraries not loaded.");
         return;
    }

    const faceMesh = new window.FaceMesh({locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`});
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
  }, [riggingData]); // Only re-run if data changes, not settings

  return (
    <div className="relative w-full h-full bg-black overflow-hidden">
      <video ref={videoRef} className="absolute top-0 left-0 w-px h-px opacity-0" playsInline muted />
      <div ref={containerRef} className="w-full h-full flex items-center justify-center">
        <canvas ref={canvasRef} className="block w-full h-full object-contain" />
      </div>
    </div>
  );
};

// --- HELPERS & MATH ---

const setupMeshOrientation = (mesh: THREE.Object3D) => {
    mesh.rotation.x = Math.PI;
    mesh.rotation.z = Math.PI;
};

const createFaceGeometry = () => {
    const geometry = new THREE.BufferGeometry();
    const vertexCount = 468;
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertexCount * 2), 2));
    geometry.setIndex(FACE_INDICES);
    return geometry;
};

// Indices into 468-point mesh
const ANCHOR_INDICES = { leftEye: 33, rightEye: 263, noseTip: 1, mouthCenter: 13, chin: 152, forehead: 10 };
const ANCHOR_KEYS = ['leftEye', 'rightEye', 'noseTip', 'mouthCenter', 'chin', 'forehead'] as const;

const getAnchors = (rigData: RiggingData, landmarks: any[]) => {
    return ANCHOR_KEYS.map(k => ({
        id: ANCHOR_INDICES[k],
        pos3D: landmarks[ANCHOR_INDICES[k]],
        pos2D: rigData[k]
    }));
};

const TRIANGLES = [
    [5, 0, 1], [0, 1, 2], [0, 2, 3], [1, 2, 3], [2, 3, 4] // Indices into anchors array
];

const tryBarycentricLock = (p: any, anchors: any[]) => {
    for (const tri of TRIANGLES) {
        const A = anchors[tri[0]];
        const B = anchors[tri[1]];
        const C = anchors[tri[2]];
        const w = barycentric(p, A.pos3D, B.pos3D, C.pos3D);
        
        if (w && w.u >= -0.01 && w.v >= -0.01 && w.w >= -0.01) {
            const x = A.pos2D.x * w.u + B.pos2D.x * w.v + C.pos2D.x * w.w;
            const y = A.pos2D.y * w.u + B.pos2D.y * w.v + C.pos2D.y * w.w;
            return { x, y };
        }
    }
    return null;
};

const calculateIDW = (p: any, anchors: any[]) => {
    let weightSum = 0, u = 0, v = 0;
    anchors.forEach(anchor => {
        const distSq = Math.pow(p.x - anchor.pos3D.x, 2) + Math.pow(p.y - anchor.pos3D.y, 2);
        const weight = 1.0 / (Math.pow(distSq, 2) + 0.000001);
        u += anchor.pos2D.x * weight;
        v += anchor.pos2D.y * weight;
        weightSum += weight;
    });
    return { x: u / weightSum, y: v / weightSum };
};

const barycentric = (p: {x:number, y:number}, a: {x:number, y:number}, b: {x:number, y:number}, c: {x:number, y:number}) => {
    const v0x = b.x - a.x, v0y = b.y - a.y;
    const v1x = c.x - a.x, v1y = c.y - a.y;
    const v2x = p.x - a.x, v2y = p.y - a.y;
    const d00 = v0x * v0x + v0y * v0y;
    const d01 = v0x * v1x + v0y * v1y;
    const d11 = v1x * v1x + v1y * v1y;
    const denom = d00 * d11 - d01 * d01;
    if (Math.abs(denom) < 0.0000001) return null;
    const v = (d11 * (v2x * v0x + v2y * v0y) - d01 * (v2x * v1x + v2y * v1y)) / denom;
    const w = (d00 * (v2x * v1x + v2y * v1y) - d01 * (v2x * v0x + v2y * v0y)) / denom;
    const u = 1.0 - v - w;
    return { u, v, w };
};

// --- MESH CONSTANTS ---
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
