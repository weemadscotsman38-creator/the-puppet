import React, { useRef, useEffect, useState, useCallback } from 'react';
import { CommsPanel } from './components/CommsPanel';

// --- TYPES ---
interface Landmark { x: number; y: number; z: number; visibility?: number; }

// --- TOPOLOGY CONSTANTS ---
// High-fidelity triangulation covering the canonical Face Mesh (468 points)
const TRIANGULATION = [
  // SILHOUETTE
  [10, 338, 297], [338, 297, 332], [297, 332, 284], [332, 284, 251], [284, 251, 389],
  [251, 389, 356], [389, 356, 454], [356, 454, 323], [454, 323, 361], [323, 361, 288],
  [361, 288, 397], [288, 397, 365], [397, 365, 379], [365, 379, 378], [379, 378, 400],
  [378, 400, 377], [400, 377, 152], [377, 152, 148], [152, 148, 176], [148, 176, 149],
  [176, 149, 150], [149, 150, 136], [150, 136, 172], [136, 172, 58], [172, 58, 132],
  [58, 132, 93], [132, 93, 234], [93, 234, 127], [234, 127, 162], [127, 162, 21],
  [162, 21, 54], [21, 54, 103], [54, 103, 67], [103, 67, 109], [67, 109, 10],

  // RIGHT EYE
  [33, 7, 163], [7, 163, 144], [163, 144, 145], [144, 145, 153], [145, 153, 154],
  [153, 154, 155], [154, 155, 133], [33, 246, 161], [246, 161, 160], [161, 160, 159],
  [160, 159, 158], [159, 158, 157], [158, 157, 173], [157, 173, 133],

  // LEFT EYE
  [263, 249, 390], [249, 390, 373], [390, 373, 374], [373, 374, 380], [374, 380, 381],
  [380, 381, 382], [381, 382, 362], [263, 466, 388], [466, 388, 387], [388, 387, 386],
  [387, 386, 385], [386, 385, 384], [385, 384, 398], [384, 398, 362],

  // RIGHT EYEBROW
  [46, 53, 52], [53, 52, 65], [52, 65, 55], [65, 55, 70], [55, 70, 63], [70, 63, 105],
  [63, 105, 66], [105, 66, 107],

  // LEFT EYEBROW
  [276, 283, 282], [283, 282, 295], [282, 295, 285], [295, 285, 300], [285, 300, 293],
  [300, 293, 334], [293, 334, 296], [334, 296, 336],

  // NOSE
  [168, 6, 197], [6, 197, 195], [197, 195, 5], [195, 5, 4], [5, 4, 275], [4, 275, 45],
  [275, 45, 220], [45, 220, 115], [220, 115, 218], [195, 248, 236], [248, 236, 3],
  [236, 3, 196], [3, 196, 197],

  // MOUTH
  [61, 185, 40], [185, 40, 39], [40, 39, 37], [39, 37, 0], [37, 0, 267], [0, 267, 269],
  [267, 269, 270], [269, 270, 409], [270, 409, 291], [61, 146, 91], [146, 91, 181],
  [91, 181, 84], [181, 84, 17], [84, 17, 314], [17, 314, 405], [314, 405, 321],
  [405, 321, 375], [291, 375, 321],

  // LIPS
  [78, 95, 88], [95, 88, 178], [88, 178, 87], [178, 87, 14], [87, 14, 317],
  [14, 317, 402], [317, 402, 318], [402, 318, 324], [318, 324, 308], [324, 308, 415],
  [308, 415, 310], [415, 310, 311], [310, 311, 312], [311, 312, 13], [312, 13, 82],
  [13, 82, 81], [82, 81, 80], [81, 80, 191], [80, 191, 78], [191, 78, 95],

  // CONNECTORS
  [54, 68, 103], [68, 103, 104], [103, 104, 69], [104, 69, 108], [69, 108, 151],
  [108, 151, 10], [338, 297, 299], [297, 299, 337], [299, 337, 336], [337, 336, 296],
  [336, 296, 334], [101, 100, 120], [100, 120, 119], [120, 119, 47], [119, 47, 114],
  [123, 117, 118], [117, 118, 119], [118, 119, 100], [47, 126, 209], [126, 209, 49],
  [342, 351, 413], [413, 441, 442], [441, 442, 443], [442, 443, 444], [443, 444, 445],
  [444, 445, 342], [143, 156, 124], [156, 124, 46], [124, 46, 53], [46, 53, 52],
  [53, 52, 65], [50, 117, 123], [117, 123, 147], [123, 147, 187], [147, 187, 207],
  [187, 207, 216], [207, 216, 212], [216, 212, 214]
];

const App: React.FC = () => {
  const webcamRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holisticRef = useRef<any>(null);
  const requestRef = useRef<number | null>(null);
  const processingRef = useRef<boolean>(false);
  
  // --- STATE ---
  const [status, setStatus] = useState<string>("INITIALIZING NEURAL NET...");
  const [isReady, setIsReady] = useState(false);
  
  // The "Skin"
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [sourceLandmarks, setSourceLandmarks] = useState<Landmark[] | null>(null);
  
  // Flags
  const [isScanning, setIsScanning] = useState(false);
  const [showMesh, setShowMesh] = useState(true);

  // --- REFS FOR RENDER LOOP ---
  const sourceImageRef = useRef<HTMLImageElement | null>(null);
  const sourceLandmarksRef = useRef<Landmark[] | null>(null);
  const isScanningRef = useRef(false);
  const showMeshRef = useRef(true);

  // Sync state to refs
  useEffect(() => { sourceImageRef.current = sourceImage; }, [sourceImage]);
  useEffect(() => { sourceLandmarksRef.current = sourceLandmarks; }, [sourceLandmarks]);
  useEffect(() => { isScanningRef.current = isScanning; }, [isScanning]);
  useEffect(() => { showMeshRef.current = showMesh; }, [showMesh]);

  // --- 3. THE CORE LOGIC ---
  const onResults = useCallback((results: any) => {
    // Release lock once processing is done
    processingRef.current = false;

    // A. IMAGE SCANNING MODE (Runs once per upload)
    if (isScanningRef.current) {
        if (results.faceLandmarks) {
            console.log("Face Detected in Image!", results.faceLandmarks);
            setSourceLandmarks(results.faceLandmarks); 
            // Manual Ref Update
            sourceLandmarksRef.current = results.faceLandmarks;
            setStatus("IDENTITY CAPTURED. PROJECTION ACTIVE.");
        } else {
            setStatus("ERROR: NO FACE FOUND IN IMAGE. TRY ANOTHER.");
            setSourceImage(null);
            sourceImageRef.current = null;
        }
        setIsScanning(false); 
        isScanningRef.current = false;
        return;
    }

    // B. LIVE PROJECTION MODE
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;

    // Clear
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const hasFace = !!results.faceLandmarks;
    const hasPose = !!results.poseLandmarks;
    const hasLeftHand = !!results.leftHandLandmarks;
    const hasRightHand = !!results.rightHandLandmarks;

    // If we have a source identity AND a live face
    if (sourceImageRef.current && sourceLandmarksRef.current && hasFace) {
        try {
            renderProjection(ctx, sourceImageRef.current, sourceLandmarksRef.current, results.faceLandmarks);
        } catch (e) {
            // Silently fail on render glitch, don't crash loop
        }
    } 
    
    // Always draw debug mesh if enabled
    if (showMeshRef.current) {
        if (hasFace) drawDebugMesh(ctx, results.faceLandmarks, "#00ff41"); // Green Face
        if (hasPose) drawDebugMesh(ctx, results.poseLandmarks, "#bc13fe", 4); // Purple Body
        if (hasLeftHand) drawDebugMesh(ctx, results.leftHandLandmarks, "#00f3ff", 2); // Blue Hand
        if (hasRightHand) drawDebugMesh(ctx, results.rightHandLandmarks, "#00f3ff", 2); // Blue Hand
    } else if (!sourceImageRef.current && (hasFace || hasPose)) {
        // Force draw mesh if no source image
        if (hasFace) drawDebugMesh(ctx, results.faceLandmarks, "#00ff41");
        if (hasPose) drawDebugMesh(ctx, results.poseLandmarks, "#bc13fe");
        if (hasLeftHand) drawDebugMesh(ctx, results.leftHandLandmarks, "#00f3ff");
        if (hasRightHand) drawDebugMesh(ctx, results.rightHandLandmarks, "#00f3ff");
    }

  }, []);

  // --- 1. SETUP AI ENGINE ---
  useEffect(() => {
    const loadAI = async () => {
      let attempts = 0;
      while (!(window as any).Holistic && attempts < 100) {
        await new Promise(r => setTimeout(r, 100));
        attempts++;
      }
      if (!(window as any).Holistic) { setStatus("FATAL: AI MODEL MISSING"); return; }

      const holistic = new (window as any).Holistic({
        locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
      });

      holistic.setOptions({
        modelComplexity: 1,
        smoothLandmarks: true,
        enableSegmentation: false,
        refineFaceLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      holistic.onResults(onResults);
      holisticRef.current = holistic;
      setIsReady(true);
      setStatus("ENGINE ONLINE. WAITING FOR INPUT.");
    };
    loadAI();
    return () => { if (requestRef.current) cancelAnimationFrame(requestRef.current); }
  }, [onResults]);

  // --- 2. CAMERA LOOP ---
  const startCamera = async () => {
      try {
          const stream = await navigator.mediaDevices.getUserMedia({ 
              video: { width: 1280, height: 720, facingMode: "user" } 
          });
          if (webcamRef.current) {
              webcamRef.current.srcObject = stream;
              webcamRef.current.onloadedmetadata = () => {
                  webcamRef.current?.play();
                  // Start loop only after metadata is loaded
                  requestRef.current = requestAnimationFrame(processFrame);
              };
          }
      } catch (e) { setStatus("CAMERA ACCESS DENIED"); }
  };

  const processFrame = async () => {
      if (
          webcamRef.current && 
          holisticRef.current && 
          !isScanningRef.current &&
          !processingRef.current && // Check semaphore
          webcamRef.current.readyState >= 2 && // Ensure has data
          webcamRef.current.videoWidth > 0 && 
          webcamRef.current.videoHeight > 0
      ) {
          processingRef.current = true; // Lock
          try {
             await holisticRef.current.send({ image: webcamRef.current });
          } catch (e) {
             processingRef.current = false; // Unlock on error
          }
      } else if (processingRef.current) {
          // If locked, just skip this frame, don't crash
      }
      
      requestRef.current = requestAnimationFrame(processFrame);
  };

  // --- 4. THE PROJECTION RENDERER ---
  const renderProjection = (
      ctx: CanvasRenderingContext2D, 
      img: HTMLImageElement, 
      srcMesh: Landmark[], 
      dstMesh: Landmark[]
  ) => {
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;

      if (!img.complete || img.naturalWidth === 0) return;

      TRIANGULATION.forEach(indices => {
          if (!srcMesh[indices[0]] || !srcMesh[indices[1]] || !srcMesh[indices[2]] ||
              !dstMesh[indices[0]] || !dstMesh[indices[1]] || !dstMesh[indices[2]]) return;

          // Source (Image)
          const u0 = srcMesh[indices[0]].x * img.width;
          const v0 = srcMesh[indices[0]].y * img.height;
          const u1 = srcMesh[indices[1]].x * img.width;
          const v1 = srcMesh[indices[1]].y * img.height;
          const u2 = srcMesh[indices[2]].x * img.width;
          const v2 = srcMesh[indices[2]].y * img.height;

          // Dest (Live Face) - Mirroring X
          const x0 = (1 - dstMesh[indices[0]].x) * w;
          const y0 = dstMesh[indices[0]].y * h;
          const x1 = (1 - dstMesh[indices[1]].x) * w;
          const y1 = dstMesh[indices[1]].y * h;
          const x2 = (1 - dstMesh[indices[2]].x) * w;
          const y2 = dstMesh[indices[2]].y * h;

          warpTriangle(ctx, img, 
              u0, v0, u1, v1, u2, v2,
              x0, y0, x1, y1, x2, y2
          );
      });
  };

  const warpTriangle = (
      ctx: CanvasRenderingContext2D,
      img: HTMLImageElement,
      u0: number, v0: number, u1: number, v1: number, u2: number, v2: number,
      x0: number, y0: number, x1: number, y1: number, x2: number, y2: number
  ) => {
      const deltaU0 = u1 - u0;
      const deltaV0 = v1 - v0;
      const deltaU1 = u2 - u0;
      const deltaV1 = v2 - v0;
      const detSrc = deltaU0 * deltaV1 - deltaU1 * deltaV0;

      if (Math.abs(detSrc) < 0.0001) return;

      const deltaX0 = x1 - x0;
      const deltaY0 = y1 - y0;
      const deltaX1 = x2 - x0;
      const deltaY1 = y2 - y0;

      const a = (deltaX0 * deltaV1 - deltaX1 * deltaV0) / detSrc;
      const b = (deltaU0 * deltaX1 - deltaU1 * deltaX0) / detSrc;
      const c = x0 - a * u0 - b * v0;
      
      const d = (deltaY0 * deltaV1 - deltaY1 * deltaV0) / detSrc;
      const e = (deltaU0 * deltaY1 - deltaU1 * deltaY0) / detSrc;
      const f = y0 - d * u0 - e * v0;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.clip();

      if (isFinite(a) && isFinite(b) && isFinite(c) && isFinite(d) && isFinite(e) && isFinite(f)) {
          ctx.transform(a, d, b, e, c, f);
          ctx.drawImage(img, 0, 0);
      }
      
      ctx.restore();
  };

  const drawDebugMesh = (
      ctx: CanvasRenderingContext2D, 
      landmarks: Landmark[], 
      color: string, 
      skip: number = 0
    ) => {
      ctx.fillStyle = color;
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      
      for(let i=0; i<landmarks.length; i++) {
          // Visibility check implies existence of z/visibility data (common in pose)
          if (landmarks[i].visibility !== undefined && (landmarks[i].visibility || 0) < 0.5) continue;

          if (skip > 0 && i % skip !== 0) continue;

          const l = landmarks[i];
          const x = (1 - l.x) * w;
          const y = l.y * h;
          ctx.fillRect(x-1, y-1, 2, 2);
      }
  };

  // --- 5. INGESTION HANDLER ---
  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files?.[0]) {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.src = URL.createObjectURL(e.target.files[0]);
          img.onload = async () => {
              setSourceImage(img);
              setIsScanning(true);
              
              sourceImageRef.current = img;
              isScanningRef.current = true;
              processingRef.current = true; // Lock logic for scan

              setStatus("SCANNING UPLOAD FOR FACE TOPOLOGY...");
              
              if(holisticRef.current) await holisticRef.current.send({ image: img });
              processingRef.current = false;
          };
      }
  };

  return (
    <div className="min-h-screen bg-black text-neon-green font-mono flex flex-col">
      {/* HUD */}
      <div className="bg-gray-900 p-4 border-b border-neon-green/30 flex flex-col md:flex-row justify-between items-center z-10 gap-4">
          <div>
              <h1 className="text-xl font-bold tracking-widest italic">DAD-OPS: AUTO-INGEST</h1>
              <div className="text-xs text-neon-green/70">REAL-TIME HOLISTIC RETARGETING</div>
          </div>
          
          <div className="text-xs border border-neon-green/30 px-3 py-1 rounded bg-black/50 text-center">
              STATUS: <span className="animate-pulse">{status}</span>
          </div>

          <div className="flex gap-2">
              <button 
                  onClick={() => setShowMesh(!showMesh)} 
                  className={`px-3 py-2 border border-neon-green/50 rounded hover:bg-neon-green/10 text-xs font-bold transition-all ${showMesh ? 'bg-neon-green/20' : ''}`}
              >
                  {showMesh ? "HIDE MESH" : "SHOW MESH"}
              </button>
              
              {!webcamRef.current?.srcObject ? (
                  <button onClick={startCamera} disabled={!isReady} className="bg-neon-green text-black px-4 py-2 rounded font-bold hover:bg-white disabled:opacity-50 transition-all">
                      START SYSTEM
                  </button>
              ) : (
                  <label className="bg-neon-blue text-black px-4 py-2 rounded font-bold cursor-pointer hover:bg-white transition-all">
                      UPLOAD FACE
                      <input type="file" hidden onChange={handleUpload} accept="image/*" />
                  </label>
              )}
          </div>
      </div>

      {/* VIEWPORT */}
      <div className="flex-1 relative flex items-center justify-center bg-gray-950 overflow-hidden">
          {/* Hidden Inputs */}
          <video ref={webcamRef} className="absolute opacity-0 pointer-events-none" playsInline muted />
          
          {/* Main Output */}
          <div className="relative border-2 border-neon-green/30 shadow-[0_0_50px_rgba(0,255,65,0.1)] bg-black rounded-lg overflow-hidden max-w-full max-h-full aspect-video">
              <canvas ref={canvasRef} width={1280} height={720} className="w-full h-full object-contain" />
              
              {/* Overlay for "No Face" state */}
              {!sourceImage && webcamRef.current?.srcObject && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="text-center opacity-50 bg-black/50 p-8 rounded-xl border border-neon-green/20 backdrop-blur-sm">
                          <h2 className="text-4xl font-bold mb-2 text-neon-green">WAITING FOR TARGET</h2>
                          <p className="text-sm tracking-widest">UPLOAD A PHOTO TO BEGIN NEURAL PROJECTION</p>
                      </div>
                  </div>
              )}
          </div>
          
          {/* Voice Comms Layer */}
          <CommsPanel />
      </div>
    </div>
  );
};

export default App;