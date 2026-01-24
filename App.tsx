import React, { useRef, useEffect, useState, useCallback } from 'react';
import { 
  ScanFace, Zap, Settings, Image as ImageIcon, 
  Upload, ChevronRight, Sliders, History, User, Terminal,
  MousePointer2, CheckCircle2, Video, Monitor, Radio,
  MessageSquareQuote, Edit3, Mic2
} from 'lucide-react';

// FIX: Use relative imports instead of aliases
import { useLiveMedia } from "./hooks/useLiveMedia";

// --- TYPES ---
interface Landmark { x: number; y: number; z: number; }
interface Template { id: string; name: string; url: string; }
interface LogEntry { time: string; msg: string; type: 'info' | 'error' | 'success' }
interface Pins { 
    leftEye: {x:number, y:number}, 
    rightEye: {x:number, y:number}, 
    nose: {x:number, y:number},
    mouth: {x:number, y:number},
    chin: {x:number, y:number} 
}

// --- CONSTANTS ---
const TEMPLATES: Template[] = [
  { id: 'batman', name: 'Batman', url: 'https://upload.wikimedia.org/wikipedia/en/1/17/Batman-BenAffleck.jpg' },
  { id: 'spidey', name: 'Spidey', url: 'https://upload.wikimedia.org/wikipedia/en/2/21/Web_of_Spider-Man_Vol_1_129-1.png' },
];

// INDICES FOR PER-REGION SMOOTHING
// Lips and Eyes need low damping (fast response), everything else gets high damping (smooth stability)
const HIGH_MOBILITY_REGIONS = new Set([
  // Lips (Outer & Inner loop)
  0, 13, 14, 17, 37, 39, 40, 61, 78, 80, 81, 82, 84, 87, 88, 91, 95, 146, 178, 181, 185, 191, 
  267, 269, 270, 291, 308, 310, 311, 312, 314, 317, 318, 321, 324, 375, 402, 405, 409, 415,
  12, 38, 41, 42, 85, 86, 179, 180, 183, 184, 268, 271, 272, 315, 316, 325, 403, 404, 408, 
  // Eyes (Lids & Contour)
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
  362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398
]);

// Expanded triangulation for better coverage
const TRIANGULATION = [
  [10, 338, 297], [338, 297, 332], [297, 332, 284], [332, 284, 251], [284, 251, 389],
  [251, 389, 356], [356, 454, 323], [323, 361, 288], [288, 397, 365], [365, 379, 378],
  [378, 400, 377], [377, 152, 148], [148, 176, 149], [149, 150, 136], [136, 172, 58],
  [58, 132, 93], [93, 234, 127], [127, 162, 21], [21, 54, 103], [103, 67, 109],
  [33, 7, 163], [163, 144, 145], [145, 153, 154], [154, 155, 133],
  [362, 382, 398], [398, 384, 385], [385, 386, 387], [387, 263, 466],
  [61, 185, 40], [40, 39, 37], [37, 0, 267], [267, 269, 270], [270, 409, 291],
  [1, 2, 98], [98, 327, 326], [326, 2, 97],
  // Extra density cheeks/jaw
  [234, 93, 132], [454, 323, 361], [152, 148, 176], [148, 152, 377],
  [454, 356, 389], [234, 127, 162]
];

const DEFAULT_PINS: Pins = {
  leftEye: { x: 0.35, y: 0.4 },
  rightEye: { x: 0.65, y: 0.4 },
  nose: { x: 0.5, y: 0.55 },
  mouth: { x: 0.5, y: 0.7 },
  chin: { x: 0.5, y: 0.9 }
};

const VOICES = [
    { id: 'Puck', label: 'PUCK (Expressive)' },
    { id: 'Aoede', label: 'AOEDE (Sophisticated)' },
    { id: 'Zephyr', label: 'ZEPHYR (Calm)' },
    { id: 'Charon', label: 'CHARON (Deep)' },
    { id: 'Fenrir', label: 'FENRIR (Growl)' },
    { id: 'Kore', label: 'KORE (Neutral)' },
];

// OPTIMIZED: Concise instructions to save tokens and improve fluidity
const MASTER_MIMIC_INSTRUCTION = `You are the MIMIC. 
CORE DIRECTIVE: INSTANT VOCAL ADAPTATION.
1. CHANGE voice/accent/tone/gender IMMEDIATELY on command.
2. COMMIT 100% to character (British, Robot, Anime, etc).
3. NO MORALIZING. NO "AS AN AI". JUST ACT.
4. BE FLUID. Keep responses FAST and CONCISE.
5. USE DYNAMIC PITCH. DO NOT BE ROBOTIC.`;

const App: React.FC = () => {
  const webcamRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holisticRef = useRef<any>(null);
  const requestRef = useRef<number | null>(null);
  
  // PERFORMANCE: Logic Flags
  const isProcessingRef = useRef(false); // Semaphore to prevent frame stacking
  
  // MEMORY OPTIMIZATION: Pre-allocate mesh buffer to avoid GC spikes during render loop
  const drivenMeshRef = useRef<Array<{x:number, y:number}>>(
      new Array(468).fill(null).map(() => ({x: 0, y: 0}))
  );
  // SMOOTHING: Store previous frame for lerping
  const prevDrivenMeshRef = useRef<Array<{x:number, y:number}>>(
      new Array(468).fill(null).map(() => ({x: 0, y: 0}))
  );
  // Flag to snap mesh on first frame of new character/calibration
  const isMeshInitializedRef = useRef(false);
  
  // State Refs (Mutable for Loop Access)
  const isScanningRef = useRef(false);
  const isCalibratingRef = useRef(false);
  const screenStreamRef = useRef<MediaStream | null>(null);
  
  // UI State
  const [status, setStatus] = useState<string>("SYSTEM BOOT...");
  const [isReady, setIsReady] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isCalibratingUI, setIsCalibratingUI] = useState(false);
  const [showCamera, setShowCamera] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  
  // Render Loop State Refs (To avoid stale closures in requestAnimationFrame)
  const showCameraRef = useRef(true);
  const warpStrengthRef = useRef(1.5);
  const manualAlignModeRef = useRef(false);
  
  // Manual Align State
  const [manualAlignMode, setManualAlignModeState] = useState(false);
  const [pins, setPins] = useState<Pins>(DEFAULT_PINS);
  const [activePin, setActivePin] = useState<string | null>(null);
  
  // Model Data
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [sourceLandmarks, setSourceLandmarks] = useState<Landmark[] | null>(null);
  const [driverNeutral, setDriverNeutral] = useState<Landmark[] | null>(null);
  
  // Settings
  const [warpStrength, setWarpStrengthState] = useState(1.5);
  const [activeTab, setActiveTab] = useState<'library' | 'settings' | 'comms'>('library');
  const [selectedVoice, setSelectedVoice] = useState('Puck'); // Default to Puck for expressiveness
  const [volume, setVolume] = useState(0);
  const [systemInstruction, setSystemInstruction] = useState(MASTER_MIMIC_INSTRUCTION);
  const [showPromptEdit, setShowPromptEdit] = useState(false);

  // Sync State to Refs
  useEffect(() => { showCameraRef.current = showCamera; }, [showCamera]);
  useEffect(() => { warpStrengthRef.current = warpStrength; }, [warpStrength]);
  useEffect(() => { manualAlignModeRef.current = manualAlignMode; }, [manualAlignMode]);

  // Wrappers to update both state and ref
  const setWarpStrength = (val: number) => {
      setWarpStrengthState(val);
      warpStrengthRef.current = val;
  };
  const setManualAlignMode = (val: boolean) => {
      setManualAlignModeState(val);
      manualAlignModeRef.current = val;
  };

  // Comms Hooks
  const { connect, disconnect, isConnected, isConnecting, error, sendVideoFrame } = useLiveMedia({
      onAudioLevel: (level) => setVolume(level)
  });

  // --- LOGGING SYSTEM ---
  const log = (msg: string, type: 'info' | 'error' | 'success' = 'info') => {
      const now = new Date();
      const time = `${now.getHours()}:${now.getMinutes()}:${now.getSeconds()}`;
      setLogs(prev => [{ time, msg, type }, ...prev].slice(0, 50));
      if (type === 'error') setStatus("ERROR: " + msg);
      else setStatus(msg.toUpperCase());
  };

  // --- SETUP ---
  useEffect(() => {
    const loadAI = async () => {
      log("Loading MediaPipe Holistic...", 'info');
      let attempts = 0;
      while (!(window as any).Holistic && attempts < 100) {
        await new Promise(r => setTimeout(r, 100));
        attempts++;
      }
      if (!(window as any).Holistic) { log("Failed to load MediaPipe JS", 'error'); return; }

      const holistic = new (window as any).Holistic({
        locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
      });

      holistic.setOptions({
        modelComplexity: 1, // Keep 1 for balance, 2 is too slow, 0 is too dumb
        smoothLandmarks: true,
        enableSegmentation: false,
        smoothSegmentation: false,
        refineFaceLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      holistic.onResults(onResults);
      holisticRef.current = holistic;
      setIsReady(true);
      log("Neural Engine Online", 'success');
    };
    loadAI();
    return () => { if (requestRef.current) cancelAnimationFrame(requestRef.current); }
  }, []);

  const startCamera = async () => {
      try {
          log("Requesting Camera Access...", 'info');
          const stream = await navigator.mediaDevices.getUserMedia({ 
              video: { width: 1280, height: 720, facingMode: "user", frameRate: { ideal: 30 } } 
          });
          if (webcamRef.current) {
              webcamRef.current.srcObject = stream;
              // Wait for metadata to ensure size is correct
              webcamRef.current.onloadedmetadata = () => {
                  webcamRef.current?.play();
                  log("Camera Active. Starting Loop.", 'success');
                  processFrame();
              };
          }
      } catch (e) { log("Camera Blocked: " + e, 'error'); }
  };

  const processFrame = async () => {
      // Semaphore check: Drop frame if previous is still crunching
      if (isProcessingRef.current) {
          requestRef.current = requestAnimationFrame(processFrame);
          return;
      }

      if (webcamRef.current && holisticRef.current && !isScanningRef.current && !manualAlignModeRef.current) {
          try {
              isProcessingRef.current = true;
              await holisticRef.current.send({ image: webcamRef.current });
          } catch (e) { 
              // console.error(e); 
          } finally {
              isProcessingRef.current = false;
          }
      }
      requestRef.current = requestAnimationFrame(processFrame);
  };

  // --- COMMS LOGIC ---
  const toggleConnection = async () => {
      if (isConnected) {
          disconnect();
          log("AI Uplink Terminated", 'info');
      } else {
          connect(selectedVoice, systemInstruction);
          log("AI Uplink Established", 'success');
      }
  };

  const toggleScreenShare = async () => {
      if (isScreenSharing) {
          // Stop Sharing
          if (screenStreamRef.current) {
              screenStreamRef.current.getTracks().forEach(track => track.stop());
              screenStreamRef.current = null;
          }
          setIsScreenSharing(false);
          log("Vision Uplink Closed", 'info');
      } else {
          // Start Sharing
          try {
              const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
              screenStreamRef.current = stream;
              setIsScreenSharing(true);
              log("Vision Uplink Active - Sharing Screen", 'success');
              
              // Start Frame Loop
              const track = stream.getVideoTracks()[0];
              const imageCapture = new (window as any).ImageCapture(track);
              
              const sendFrame = async () => {
                  if (!screenStreamRef.current || !screenStreamRef.current.active) {
                      setIsScreenSharing(false);
                      return;
                  }
                  try {
                      const bitmap = await imageCapture.grabFrame();
                      const canvas = document.createElement('canvas');
                      canvas.width = bitmap.width / 2; // Downscale for performance
                      canvas.height = bitmap.height / 2;
                      const ctx = canvas.getContext('2d');
                      if (ctx) {
                          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                          const base64 = canvas.toDataURL('image/jpeg', 0.7);
                          sendVideoFrame(base64);
                      }
                  } catch (e) { console.error(e); }
                  // Recursively call if connected
                  if (isConnected) setTimeout(sendFrame, 1000); 
              };
              if (isConnected) sendFrame();
              
              // Handle stop via browser UI
              track.onended = () => {
                  setIsScreenSharing(false);
                  log("Vision Uplink Stopped by User", 'info');
              };
          } catch (e) {
              log("Screen Share Failed: " + e, 'error');
          }
      }
  };

  // --- CORE LOGIC ---
  const onResults = useCallback((results: any) => {
    // NOTE: This callback relies on Refs for some state to avoid stale closures in the MediaPipe loop
    
    // A. SCANNING
    if (isScanningRef.current) {
        if (results.faceLandmarks) {
            setSourceLandmarks(results.faceLandmarks);
            log("Model Extracted Successfully", 'success');
            isScanningRef.current = false;
            isCalibratingRef.current = true;
            setIsCalibratingUI(true);
            isMeshInitializedRef.current = false; // Reset smoothing so we snap to new face
            log("Calibrating Driver...", 'info');
        } else {
            log("Auto-Scan Failed. Engaging Manual Alignment.", 'error');
            isScanningRef.current = false;
            setManualAlignMode(true);
        }
        return;
    }

    // B. CALIBRATION
    if (isCalibratingRef.current) {
        if (results.faceLandmarks) {
            setDriverNeutral(results.faceLandmarks);
            isCalibratingRef.current = false;
            setIsCalibratingUI(false);
            isMeshInitializedRef.current = false; // Reset again just in case
            log("Neural Link Established", 'success');
        }
        return;
    }

    // C. RENDERING
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false }); // Alpha: false for speed if possible, but we need composite
    if (!canvas || !ctx) return;

    // Reset transform before clearing
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // DRAW CAMERA FEED (Explicitly)
    if (showCameraRef.current && webcamRef.current) {
        ctx.save();
        ctx.globalAlpha = 0.5; // Dim camera so mesh is visible
        ctx.drawImage(webcamRef.current, 0, 0, canvas.width, canvas.height);
        ctx.restore();
    }

    if (manualAlignModeRef.current && sourceImage) {
        const scale = Math.min(canvas.width / sourceImage.width, canvas.height / sourceImage.height);
        const x = (canvas.width / 2) - (sourceImage.width / 2) * scale;
        const y = (canvas.height / 2) - (sourceImage.height / 2) * scale;
        ctx.drawImage(sourceImage, x, y, sourceImage.width * scale, sourceImage.height * scale);
        drawPins(ctx);
    } 
    else if (sourceImage && sourceLandmarks && driverNeutral && results.faceLandmarks) {
        renderNeuralPuppet(ctx, sourceImage, sourceLandmarks, driverNeutral, results.faceLandmarks);
    }
    else if (results.faceLandmarks) {
        drawDebugMesh(ctx, results.faceLandmarks);
    }

  }, [sourceImage, sourceLandmarks, driverNeutral, pins, activePin]); 
  // removed simple types from dependency array to rely on refs

  // --- HELPERS ---
  const drawDebugMesh = (ctx: CanvasRenderingContext2D, landmarks: Landmark[]) => {
      ctx.fillStyle = "#00FF00";
      // Draw ALL landmarks for "Super Accurate" confidence
      for(let i=0; i<landmarks.length; i++) {
          const l = landmarks[i];
          const x = l.x * ctx.canvas.width;
          const y = l.y * ctx.canvas.height;
          ctx.fillRect(x, y, 2, 2);
      }
  };

  const generateMeshFromPins = () => {
      const mesh = new Array(468).fill({ x: 0.5, y: 0.5, z: 0 });
      const stdLE = {x: 0.3, y: 0.4};
      const stdRE = {x: 0.7, y: 0.4};
      const userWidth = pins.rightEye.x - pins.leftEye.x;
      const stdWidth = stdRE.x - stdLE.x;
      const scaleX = userWidth / stdWidth;
      const userHeight = pins.mouth.y - pins.leftEye.y;
      const stdHeight = 0.75 - 0.4;
      const scaleY = userHeight / stdHeight;
      const offsetX = pins.leftEye.x - (stdLE.x * scaleX);
      const offsetY = pins.leftEye.y - (stdLE.y * scaleY);

      const set = (idx: number, relX: number, relY: number) => {
          mesh[idx] = { x: offsetX + (relX * scaleX), y: offsetY + (relY * scaleY), z: 0 };
      };

      set(33, 0.3, 0.4); set(133, 0.25, 0.4); 
      set(362, 0.7, 0.4); set(263, 0.75, 0.4); 
      set(61, 0.4, 0.75); set(291, 0.6, 0.75); 
      set(0, 0.5, 0.7); set(17, 0.5, 0.8); 
      set(1, 0.5, 0.55); 
      set(10, 0.5, 0.1); 
      set(152, 0.5, 0.95); 
      set(234, 0.1, 0.5); 
      set(454, 0.9, 0.5); 

      return mesh;
  };

  const confirmManualAlign = () => {
      const syntheticMesh = generateMeshFromPins();
      setSourceLandmarks(syntheticMesh);
      setManualAlignMode(false);
      isCalibratingRef.current = true;
      setIsCalibratingUI(true);
      isMeshInitializedRef.current = false; // Reset smoothing
      log("Manual Rig Confirmed. Calibrating...", 'success');
  };

  const drawPins = (ctx: CanvasRenderingContext2D) => {
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const drawPin = (key: string, x: number, y: number, color: string) => {
          ctx.fillStyle = color;
          ctx.beginPath(); ctx.arc(x * w, y * h, 15, 0, Math.PI*2); ctx.fill();
          ctx.strokeStyle = "white"; ctx.lineWidth = 3; ctx.stroke();
          if (activePin === key) {
              ctx.beginPath(); ctx.arc(x * w, y * h, 25, 0, Math.PI*2); ctx.stroke();
          }
      };
      drawPin('leftEye', pins.leftEye.x, pins.leftEye.y, '#00ffff');
      drawPin('rightEye', pins.rightEye.x, pins.rightEye.y, '#00ffff');
      drawPin('nose', pins.nose.x, pins.nose.y, '#ffff00');
      drawPin('mouth', pins.mouth.x, pins.mouth.y, '#ff00ff');
      drawPin('chin', pins.chin.x, pins.chin.y, '#ff00ff');
  };

  const renderNeuralPuppet = (
      ctx: CanvasRenderingContext2D, 
      img: HTMLImageElement, 
      srcRest: Landmark[], 
      drvRest: Landmark[],
      drvLive: Landmark[]
  ) => {
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      const strength = warpStrengthRef.current;

      // 1. Calculate Driven Mesh Points (Zero Allocation)
      const drivenMesh = drivenMeshRef.current;
      const prevMesh = prevDrivenMeshRef.current;
      const isInitialized = isMeshInitializedRef.current;
      
      // Optimization: Using for-loop instead of map to prevent garbage collection spikes
      for (let i = 0; i < srcRest.length; i++) {
          const srcPt = srcRest[i];
          const drvR = drvRest[i];
          const drvL = drvLive[i];

          const targetX = srcPt.x + ((1 - drvL.x) - (1 - drvR.x)) * strength;
          const targetY = srcPt.y + (drvL.y - drvR.y) * strength;
          
          let currentX, currentY;

          if (!isInitialized) {
              // Snap immediately on first frame
              currentX = targetX;
              currentY = targetY;
          } else {
              // TEMPORAL SMOOTHING:
              // Fast Alpha (0.75) for Lips/Eyes to capture speech and blinks
              // Slow Alpha (0.15) for Face/Jaw to reduce micro-jitter
              const alpha = HIGH_MOBILITY_REGIONS.has(i) ? 0.75 : 0.15;
              
              currentX = prevMesh[i].x + (targetX - prevMesh[i].x) * alpha;
              currentY = prevMesh[i].y + (targetY - prevMesh[i].y) * alpha;
          }
          
          drivenMesh[i].x = currentX;
          drivenMesh[i].y = currentY;
          
          // Update history
          prevMesh[i].x = currentX;
          prevMesh[i].y = currentY;
      }
      
      // Mark initialized after first pass
      isMeshInitializedRef.current = true;

      // 2. Render Triangles
      for(let i=0; i<TRIANGULATION.length; i++) {
          const indices = TRIANGULATION[i];
          const i0 = indices[0];
          const i1 = indices[1];
          const i2 = indices[2];

          // UV Calculation (Simplified for speed)
          const getUV = (idx: number) => {
              const pt = srcRest[idx];
              return { u: pt.x * img.width, v: pt.y * img.height };
          };

          const uv0 = getUV(i0);
          const uv1 = getUV(i1);
          const uv2 = getUV(i2);

          const x0 = drivenMesh[i0].x * w;
          const y0 = drivenMesh[i0].y * h;
          const x1 = drivenMesh[i1].x * w;
          const y1 = drivenMesh[i1].y * h;
          const x2 = drivenMesh[i2].x * w;
          const y2 = drivenMesh[i2].y * h;

          warpTriangle(ctx, img, uv0.u, uv0.v, uv1.u, uv1.v, uv2.u, uv2.v, x0, y0, x1, y1, x2, y2);
      }
  };

  const warpTriangle = (
      ctx: CanvasRenderingContext2D,
      img: HTMLImageElement,
      u0: number, v0: number, u1: number, v1: number, u2: number, v2: number,
      x0: number, y0: number, x1: number, y1: number, x2: number, y2: number
  ) => {
      // Basic culling
      if (x0 < -100 || x0 > ctx.canvas.width + 100) return;

      ctx.save();
      ctx.beginPath(); 
      ctx.moveTo(x0, y0); 
      ctx.lineTo(x1, y1); 
      ctx.lineTo(x2, y2); 
      ctx.closePath(); 
      ctx.clip();
      
      const deltaU0 = u1 - u0; const deltaV0 = v1 - v0;
      const deltaU1 = u2 - u0; const deltaV1 = v2 - v0;
      const deltaX0 = x1 - x0; const deltaY0 = y1 - y0;
      const deltaX1 = x2 - x0; const deltaY1 = y2 - y0;
      const det = deltaU0 * deltaV1 - deltaU1 * deltaV0;
      
      if (Math.abs(det) > 0.0001) {
          const a = (deltaX0 * deltaV1 - deltaX1 * deltaV0) / det;
          const b = (deltaU0 * deltaX1 - deltaU1 * deltaX0) / det;
          const c = x0 - a * u0 - b * v0;
          const d = (deltaY0 * deltaV1 - deltaY1 * deltaV0) / det;
          const e = (deltaU0 * deltaY1 - deltaU1 * deltaY0) / det;
          const f = y0 - d * u0 - e * v0;
          ctx.transform(a, d, b, e, c, f);
          ctx.drawImage(img, 0, 0);
      }
      ctx.restore();
  };

  const loadTemplate = (url: string) => {
      log(`Loading Template: ${url.split('/').pop()}...`, 'info');
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url;
      img.onload = () => {
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = img.naturalWidth;
          tempCanvas.height = img.naturalHeight;
          const tempCtx = tempCanvas.getContext('2d');
          if (tempCtx) {
              try {
                  tempCtx.drawImage(img, 0, 0);
                  tempCtx.getImageData(0, 0, 1, 1); 
                  setSourceImage(img);
                  isScanningRef.current = true; 
                  log("Sending frame to Neural Engine...", 'info');
                  if(holisticRef.current) {
                      holisticRef.current.send({ image: tempCanvas })
                        .catch((e: any) => {
                            log("Engine Error: " + e, 'error');
                            isScanningRef.current = false;
                        });
                  }
              } catch (e) { log("CORS Error: Image tainted canvas.", 'error'); }
          }
      };
      img.onerror = () => log("Failed to load image URL", 'error');
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files?.[0]) {
          const url = URL.createObjectURL(e.target.files[0]);
          loadTemplate(url);
      }
  };

  const handleCanvasClick = (e: React.MouseEvent) => {
      if (!manualAlignMode) return;
      const rect = canvasRef.current!.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;

      if (activePin) {
          setPins(prev => ({ ...prev, [activePin]: { x, y } }));
          setActivePin(null);
      } else {
          const dist = (p: {x:number, y:number}) => Math.hypot(p.x - x, p.y - y);
          if (dist(pins.leftEye) < 0.05) setActivePin('leftEye');
          else if (dist(pins.rightEye) < 0.05) setActivePin('rightEye');
          else if (dist(pins.nose) < 0.05) setActivePin('nose');
          else if (dist(pins.mouth) < 0.05) setActivePin('mouth');
          else if (dist(pins.chin) < 0.05) setActivePin('chin');
      }
  };

  const calibrate = () => {
      isCalibratingRef.current = true;
      setIsCalibratingUI(true);
      isMeshInitializedRef.current = false; // Reset smoothing
      log("Re-Calibrating Driver...", 'info');
  };

  return (
    <div className="min-h-screen bg-black text-green-500 font-mono flex">
      
      <div className="w-80 bg-gray-900 border-r border-green-900 flex flex-col">
          <div className="p-4 border-b border-green-900">
              <h1 className="text-2xl font-bold flex items-center gap-2">
                  <Zap className="text-green-400" /> DAD-OPS
              </h1>
              <div className="text-xs text-green-700 mt-1">NEURAL PUPPET ENGINE v3.0</div>
          </div>

          <div className="flex border-b border-green-900">
              <button 
                  onClick={() => setActiveTab('library')}
                  className={`flex-1 p-3 flex items-center justify-center gap-2 text-sm font-bold transition-colors
                      ${activeTab === 'library' ? 'bg-green-900/50 text-white' : 'text-gray-500 hover:text-green-400'}`}
              >
                  <ImageIcon size={16} /> LIBRARY
              </button>
              <button 
                  onClick={() => setActiveTab('comms')}
                  className={`flex-1 p-3 flex items-center justify-center gap-2 text-sm font-bold transition-colors
                      ${activeTab === 'comms' ? 'bg-green-900/50 text-white' : 'text-gray-500 hover:text-green-400'}`}
              >
                  <Radio size={16} /> COMMS
              </button>
              <button 
                  onClick={() => setActiveTab('settings')}
                  className={`flex-1 p-3 flex items-center justify-center gap-2 text-sm font-bold transition-colors
                      ${activeTab === 'settings' ? 'bg-green-900/50 text-white' : 'text-gray-500 hover:text-green-400'}`}
              >
                  <Sliders size={16} /> TUNING
              </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
              {activeTab === 'library' ? (
                  <div className="space-y-6">
                      <div>
                          <h3 className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-2">
                              <Upload size={12} /> CUSTOM UPLOAD
                          </h3>
                          <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-700 rounded-lg hover:border-green-500 cursor-pointer transition-colors bg-gray-800/50">
                              <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                  <Upload className="w-8 h-8 mb-2 text-gray-400" />
                                  <p className="text-xs text-gray-500">Click to upload image</p>
                              </div>
                              <input type="file" className="hidden" onChange={handleUpload} accept="image/*" />
                          </label>
                      </div>

                      <div>
                          <h3 className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-2">
                              <History size={12} /> PRESETS
                          </h3>
                          <div className="grid grid-cols-2 gap-2">
                              {TEMPLATES.map(t => (
                                  <button 
                                      key={t.id}
                                      onClick={() => loadTemplate(t.url)}
                                      className="relative group aspect-square rounded-lg overflow-hidden border border-gray-700 hover:border-green-500 transition-all"
                                  >
                                      <img src={t.url} alt={t.name} className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity" />
                                      <div className="absolute bottom-0 left-0 right-0 bg-black/80 p-1 text-[10px] text-center font-bold">
                                          {t.name}
                                      </div>
                                  </button>
                              ))}
                          </div>
                      </div>
                  </div>
              ) : activeTab === 'comms' ? (
                  <div className="space-y-6">
                      {/* System Prompt Section */}
                      <div className="border border-gray-700 rounded p-2 bg-gray-900/50">
                          <div className="flex justify-between items-center mb-2">
                            <h3 className="text-xs font-bold text-gray-400 flex items-center gap-2">
                                <MessageSquareQuote size={12} /> SYSTEM PROMPT
                            </h3>
                            <button 
                                onClick={() => setShowPromptEdit(!showPromptEdit)}
                                className="text-[10px] text-green-500 flex items-center gap-1 hover:text-white"
                                disabled={isConnected}
                            >
                                <Edit3 size={10} /> {showPromptEdit ? 'HIDE' : 'EDIT'}
                            </button>
                          </div>
                          {showPromptEdit ? (
                              <textarea 
                                  value={systemInstruction}
                                  onChange={(e) => setSystemInstruction(e.target.value)}
                                  disabled={isConnected}
                                  className="w-full h-32 bg-black border border-gray-700 text-[10px] text-green-400 p-2 outline-none focus:border-green-500 rounded resize-none mb-1"
                              />
                          ) : (
                              <div className="text-[10px] text-gray-500 line-clamp-3 italic">
                                  "{systemInstruction}"
                              </div>
                          )}
                      </div>

                      <div>
                          <h3 className="text-xs font-bold text-gray-500 mb-4 flex items-center gap-2">
                              <Radio size={12} /> AI UPLINK
                          </h3>
                          <button 
                              onClick={toggleConnection}
                              disabled={isConnecting}
                              className={`w-full py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition-all
                                  ${isConnected ? 'bg-red-900/50 text-red-400 border border-red-800' : 'bg-green-600 text-black hover:bg-green-500'}`}
                          >
                              {isConnected ? 'TERMINATE UPLINK' : (isConnecting ? 'ESTABLISHING...' : 'ESTABLISH UPLINK')}
                          </button>
                      </div>

                      {isConnected && (
                          <div className="space-y-4 animate-in fade-in slide-in-from-top-4">
                              <div className="bg-gray-800 p-3 rounded border border-gray-700">
                                  <div className="flex justify-between text-xs mb-2">
                                      <span className="text-gray-400">AUDIO INPUT</span>
                                      <span className="text-green-400">{Math.round(volume * 100)}%</span>
                                  </div>
                                  <div className="flex gap-0.5 h-8 items-end">
                                      {[...Array(20)].map((_, i) => (
                                          <div 
                                              key={i} 
                                              className="w-1 bg-green-500 transition-all duration-75" 
                                              style={{ height: `${Math.min(100, Math.max(10, volume * 100 * (Math.random() + 0.5)))}%` }} 
                                          />
                                      ))}
                                  </div>
                              </div>
                              
                              <div className="bg-blue-900/20 p-2 rounded border border-blue-500/50 text-[10px] text-blue-300 flex items-center gap-2">
                                <Mic2 size={12} />
                                <span>MIMIC MODE ACTIVE: "Command me to change voice"</span>
                              </div>

                              <div>
                                  <h3 className="text-xs font-bold text-gray-500 mb-2">BASE VOICE TIMBRE</h3>
                                  <div className="grid grid-cols-2 gap-2">
                                      {VOICES.map(voice => (
                                          <button
                                              key={voice.id}
                                              onClick={() => setSelectedVoice(voice.id)}
                                              className={`px-3 py-2 rounded text-[10px] font-bold border transition-all truncate
                                                  ${selectedVoice === voice.id 
                                                      ? 'bg-green-900/50 border-green-500 text-white' 
                                                      : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-gray-500'}`}
                                          >
                                              {voice.label}
                                          </button>
                                      ))}
                                  </div>
                              </div>

                              <div>
                                  <h3 className="text-xs font-bold text-gray-500 mb-2">VISION UPLINK</h3>
                                  <button 
                                      onClick={toggleScreenShare}
                                      className={`w-full py-2 rounded border flex items-center justify-center gap-2 text-xs font-bold transition-all
                                          ${isScreenSharing 
                                              ? 'bg-blue-900/50 border-blue-500 text-blue-400 animate-pulse' 
                                              : 'bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700'}`}
                                  >
                                      <Monitor size={14} />
                                      {isScreenSharing ? 'SHARING VISUAL FEED' : 'SHARE SCREEN'}
                                  </button>
                              </div>
                          </div>
                      )}
                      
                      {error && (
                        <div className="p-3 bg-red-900/20 border border-red-500 text-red-500 text-xs rounded">
                            ERROR: {error}
                        </div>
                      )}
                  </div>
              ) : (
                  <div className="space-y-6">
                      <div>
                          <h3 className="text-xs font-bold text-gray-500 mb-4 flex items-center gap-2">
                              <Settings size={12} /> DRIVE PARAMETERS
                          </h3>
                          
                          <div className="space-y-4">
                              <div>
                                  <div className="flex justify-between text-xs mb-1">
                                      <span>Warp Strength</span>
                                      <span className="text-green-400">{warpStrength.toFixed(1)}x</span>
                                  </div>
                                  <input 
                                      type="range" min="0.5" max="3.0" step="0.1" 
                                      value={warpStrength}
                                      onChange={(e) => setWarpStrength(parseFloat(e.target.value))}
                                      className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-green-500"
                                  />
                              </div>
                          </div>
                      </div>

                      <div className="pt-4 border-t border-gray-800">
                          <button 
                              onClick={calibrate}
                              className="w-full py-2 bg-yellow-600/20 border border-yellow-600 text-yellow-500 rounded hover:bg-yellow-600/40 transition-colors text-xs font-bold flex items-center justify-center gap-2"
                          >
                              <ScanFace size={14} /> RE-CALIBRATE POSE
                          </button>
                      </div>
                  </div>
              )}
          </div>

          <div className="h-48 bg-black border-t border-green-900 flex flex-col font-mono text-[10px]">
              <div className="px-2 py-1 bg-gray-900 text-gray-500 flex items-center gap-2 border-b border-gray-800">
                  <Terminal size={10} /> SYSTEM LOG
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {logs.map((l, i) => (
                      <div key={i} className={`flex gap-2 ${l.type === 'error' ? 'text-red-500 font-bold' : l.type === 'success' ? 'text-green-400' : 'text-gray-400'}`}>
                          <span className="opacity-50">[{l.time}]</span>
                          <span>{l.msg}</span>
                      </div>
                  ))}
              </div>
          </div>
      </div>

      <div className="flex-1 relative bg-black flex flex-col">
          <div className="h-12 border-b border-gray-800 flex items-center justify-between px-4 bg-gray-900/50">
              <div className="flex items-center gap-2 text-sm text-gray-400">
                  <User size={14} />
                  <span>ACTIVE DRIVER</span>
                  <ChevronRight size={14} />
                  <span className="text-white font-bold">{sourceImage ? "MODEL LOADED" : "IDLE"}</span>
              </div>
              
              <div className="flex gap-2">
                  <button 
                      onClick={() => setShowCamera(!showCamera)}
                      className={`px-3 py-1 rounded text-xs font-bold transition-colors ${showCamera ? 'bg-green-900 text-green-400' : 'bg-gray-800 text-gray-500'}`}
                  >
                      <Video size={14} />
                  </button>
                  {!webcamRef.current?.srcObject && (
                      <button 
                          onClick={startCamera} 
                          disabled={!isReady}
                          className="bg-green-600 hover:bg-green-500 text-black px-4 py-1 rounded text-xs font-bold transition-colors disabled:opacity-50"
                      >
                          {isReady ? "ACTIVATE CAMERA" : "LOADING AI..."}
                      </button>
                  )}
              </div>
          </div>

          <div className="flex-1 relative flex items-center justify-center overflow-hidden p-8">
              <video ref={webcamRef} className="absolute opacity-0 pointer-events-none" playsInline muted />
              
              <div className="relative w-full max-w-4xl aspect-video bg-transparent rounded-xl border border-gray-800 shadow-2xl overflow-hidden group">
                  <canvas ref={canvasRef} width={1280} height={720} className="w-full h-full object-contain" onClick={handleCanvasClick} />
                  
                  {isCalibratingUI && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-50 backdrop-blur-sm">
                          <div className="text-center animate-pulse">
                              <ScanFace size={64} className="mx-auto mb-4 text-yellow-500"/>
                              <h2 className="text-2xl font-bold text-white tracking-widest">CALIBRATING</h2>
                              <p className="text-gray-400 text-sm mt-2">Look straight ahead • Relax face</p>
                          </div>
                      </div>
                  )}

                  {manualAlignMode && (
                      <div className="absolute inset-0 pointer-events-none">
                          <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-black/80 text-white px-4 py-2 rounded text-sm flex items-center gap-2">
                              <MousePointer2 size={16} />
                              {activePin ? "CLICK NEW LOCATION" : "DRAG PINS TO FEATURES"}
                          </div>
                          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-auto">
                              <button onClick={confirmManualAlign} className="bg-green-500 text-black px-6 py-3 rounded-full font-bold shadow-lg flex items-center gap-2 hover:scale-105 transition-transform">
                                  <CheckCircle2 /> CONFIRM ALIGNMENT
                              </button>
                          </div>
                      </div>
                  )}

                  {!sourceImage && webcamRef.current?.srcObject && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="text-center opacity-20 group-hover:opacity-40 transition-opacity">
                              <Zap size={96} className="mx-auto mb-4"/>
                              <h2 className="text-3xl font-black tracking-tighter">AWAITING INPUT</h2>
                              <p className="text-sm font-mono mt-2">Select a template or upload a file</p>
                          </div>
                      </div>
                  )}
              </div>
          </div>
      </div>
    </div>
  );
};

export default App;