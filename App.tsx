import React, { useRef, useEffect, useState, useCallback } from 'react';
import { CommsPanel } from './components/CommsPanel';

// --- TYPES ---
interface Landmark { x: number; y: number; z: number; visibility?: number; }

// --- SHADERS ---
const VS_SOURCE = `#version 300 es
in vec2 a_position; // Destination (Live Face) 0..1
in vec2 a_texCoord; // Source (Uploaded Face) 0..1

out vec2 v_texCoord;

void main() {
    // Convert 0->1 range to -1->1 (Clip Space)
    vec2 clipSpace = a_position * 2.0 - 1.0;
    
    // Flip Y because WebGL Y is up, but Screen Y is down
    gl_Position = vec4(clipSpace.x, -clipSpace.y, 0.0, 1.0);
    
    v_texCoord = a_texCoord;
}
`;

const FS_SOURCE = `#version 300 es
precision mediump float;

in vec2 v_texCoord;
uniform sampler2D u_texture;
out vec4 outColor;

void main() {
    outColor = texture(u_texture, v_texCoord);
}
`;

// --- TOPOLOGY ---
// Indices for 468-point face mesh triangulation
const TRIANGULATION = [
  // SILHOUETTE
  [10, 338, 297], [338, 297, 332], [297, 332, 284], [332, 284, 251], [284, 251, 389],
  [251, 389, 356], [389, 356, 454], [356, 454, 323], [454, 323, 361], [323, 361, 288],
  [361, 288, 397], [288, 397, 365], [397, 365, 379], [365, 379, 378], [379, 378, 400],
  [378, 400, 377], [400, 377, 152], [377, 152, 148], [152, 148, 176], [148, 176, 149],
  [176, 149, 150], [149, 150, 136], [150, 136, 172], [136, 172, 58], [172, 58, 132],
  [58, 132, 93], [132, 93, 234], [93, 234, 127], [234, 127, 162], [127, 162, 21],
  [162, 21, 54], [21, 54, 103], [54, 103, 67], [103, 67, 109], [67, 109, 10],
  // RIGHT EYE AREA
  [33, 7, 163], [7, 163, 144], [163, 144, 145], [144, 145, 153], [145, 153, 154],
  [153, 154, 155], [154, 155, 133], [33, 246, 161], [246, 161, 160], [161, 160, 159],
  [160, 159, 158], [159, 158, 157], [158, 157, 173], [157, 173, 133],
  // LEFT EYE AREA
  [263, 249, 390], [249, 390, 373], [390, 373, 374], [373, 374, 380], [374, 380, 381],
  [380, 381, 382], [381, 382, 362], [263, 466, 388], [466, 388, 387], [388, 387, 386],
  [387, 386, 385], [386, 385, 384], [385, 384, 398], [384, 398, 362],
  // BROWS
  [46, 53, 52], [53, 52, 65], [52, 65, 55], [65, 55, 70], [55, 70, 63], [70, 63, 105],
  [63, 105, 66], [105, 66, 107],
  [276, 283, 282], [283, 282, 295], [282, 295, 285], [295, 285, 300], [285, 300, 293],
  [300, 293, 334], [293, 334, 296], [334, 296, 336],
  // NOSE
  [168, 6, 197], [6, 197, 195], [197, 195, 5], [195, 5, 4], [5, 4, 275], [4, 275, 45],
  [275, 45, 220], [45, 220, 115], [220, 115, 218], [195, 248, 236], [248, 236, 3],
  [236, 3, 196], [3, 196, 197],
  // MOUTH & LIPS
  [61, 185, 40], [185, 40, 39], [40, 39, 37], [39, 37, 0], [37, 0, 267], [0, 267, 269],
  [267, 269, 270], [269, 270, 409], [270, 409, 291], [61, 146, 91], [146, 91, 181],
  [91, 181, 84], [181, 84, 17], [84, 17, 314], [17, 314, 405], [314, 405, 321],
  [405, 321, 375], [291, 375, 321],
  [78, 95, 88], [95, 88, 178], [88, 178, 87], [178, 87, 14], [87, 14, 317],
  [14, 317, 402], [317, 402, 318], [402, 318, 324], [318, 324, 308], [324, 308, 415],
  [308, 415, 310], [415, 310, 311], [310, 311, 312], [311, 312, 13], [312, 13, 82],
  [13, 82, 81], [82, 81, 80], [81, 80, 191], [80, 191, 78], [191, 78, 95],
  // CHEEKS / FILLERS
  [54, 68, 103], [68, 103, 104], [103, 104, 69], [104, 69, 108], [69, 108, 151],
  [108, 151, 10], [338, 297, 299], [297, 299, 337], [299, 337, 336], [337, 336, 296],
  [336, 296, 334], [101, 100, 120], [100, 120, 119], [120, 119, 47], [119, 47, 114],
  [123, 117, 118], [117, 118, 119], [118, 119, 100], [47, 126, 209], [126, 209, 49],
  [342, 351, 413], [413, 441, 442], [441, 442, 443], [442, 443, 444], [443, 444, 445],
  [444, 445, 342], [143, 156, 124], [156, 124, 46], [124, 46, 53], [46, 53, 52],
  [53, 52, 65], [50, 117, 123], [117, 123, 147], [123, 147, 187], [147, 187, 207],
  [187, 207, 216], [207, 216, 212], [216, 212, 214]
];

// Flatten for WebGL Index Buffer
const FACE_INDICES = new Uint16Array(TRIANGULATION.flat());

const App: React.FC = () => {
  // DOM Refs
  const webcamRef = useRef<HTMLVideoElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null); // For WebGL Face Render
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null); // For 2D Debug Overlay
  
  // Logic Refs
  const holisticRef = useRef<any>(null);
  const requestRef = useRef<number | null>(null);
  const processingRef = useRef<boolean>(false);
  
  // WebGL Refs
  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const vaoRef = useRef<WebGLVertexArrayObject | null>(null);
  const posBufferRef = useRef<WebGLBuffer | null>(null);
  const uvBufferRef = useRef<WebGLBuffer | null>(null);
  const textureRef = useRef<WebGLTexture | null>(null);

  // State
  const [status, setStatus] = useState<string>("INITIALIZING GPU SYSTEMS...");
  const [isReady, setIsReady] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [showMesh, setShowMesh] = useState(true);
  const [hasActiveIdentity, setHasActiveIdentity] = useState(false);

  // Synced Refs for Render Loop
  const isScanningRef = useRef(false);
  const showMeshRef = useRef(true);
  const hasActiveIdentityRef = useRef(false);

  useEffect(() => { isScanningRef.current = isScanning; }, [isScanning]);
  useEffect(() => { showMeshRef.current = showMesh; }, [showMesh]);
  useEffect(() => { hasActiveIdentityRef.current = hasActiveIdentity; }, [hasActiveIdentity]);

  // --- WEBGL INIT ---
  const initWebGL = useCallback(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    
    // Create Context
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true });
    if (!gl) { setStatus("FATAL: WEBGL 2 NOT SUPPORTED"); return; }
    glRef.current = gl;

    // Create Shaders
    const createShader = (type: number, src: string) => {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error(gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    };

    const vs = createShader(gl.VERTEX_SHADER, VS_SOURCE);
    const fs = createShader(gl.FRAGMENT_SHADER, FS_SOURCE);
    if (!vs || !fs) return;

    // Create Program
    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error(gl.getProgramInfoLog(program));
        return;
    }
    programRef.current = program;

    // Create VAO
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    vaoRef.current = vao;

    // 1. Position Buffer (Dynamic - Updates every frame)
    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, 468 * 2 * 4, gl.DYNAMIC_DRAW); // 468 points * 2 floats * 4 bytes
    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    posBufferRef.current = posBuffer;

    // 2. UV Buffer (Static per identity)
    const uvBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, 468 * 2 * 4, gl.STATIC_DRAW);
    const uvLoc = gl.getAttribLocation(program, 'a_texCoord');
    gl.enableVertexAttribArray(uvLoc);
    gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 0, 0);
    uvBufferRef.current = uvBuffer;

    // 3. Index Buffer (Static Topology)
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, FACE_INDICES, gl.STATIC_DRAW);

    // Create Texture container
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    textureRef.current = texture;

    // Clear
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

  }, []);

  // --- CORE LOOP ---
  const onResults = useCallback((results: any) => {
    processingRef.current = false;

    // 1. SCAN MODE: Capture UVs
    if (isScanningRef.current) {
        if (results.faceLandmarks) {
            const gl = glRef.current;
            const uvBuffer = uvBufferRef.current;
            if (gl && uvBuffer) {
                // Extract UVs from detected landmarks (x,y are 0..1 already)
                const uvData = new Float32Array(468 * 2);
                for(let i=0; i<468; i++) {
                    const lm = results.faceLandmarks[i];
                    uvData[i*2] = lm ? lm.x : 0;
                    uvData[i*2 + 1] = lm ? lm.y : 0;
                }
                gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
                gl.bufferData(gl.ARRAY_BUFFER, uvData, gl.STATIC_DRAW);
            }
            setStatus("NEURAL MESH LOCKED. PROJECTION ACTIVE.");
            setHasActiveIdentity(true);
            setIsScanning(false);
        } else {
            setStatus("SCAN FAILED: NO FACE DETECTED");
            setIsScanning(false);
        }
        return;
    }

    // 2. RENDER MODE
    const hasFace = !!results.faceLandmarks;
    const gl = glRef.current;

    // A. WebGL Render (The Face)
    if (gl && hasActiveIdentityRef.current && hasFace && glCanvasRef.current) {
        // Update Viewport
        gl.viewport(0, 0, glCanvasRef.current.width, glCanvasRef.current.height);
        gl.clear(gl.COLOR_BUFFER_BIT);

        // Update Positions
        const posData = new Float32Array(468 * 2);
        for(let i=0; i<468; i++) {
            const lm = results.faceLandmarks[i];
            posData[i*2] = lm.x;
            posData[i*2 + 1] = lm.y;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, posBufferRef.current);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, posData);

        // Draw
        gl.useProgram(programRef.current);
        gl.bindVertexArray(vaoRef.current);
        gl.bindTexture(gl.TEXTURE_2D, textureRef.current);
        gl.drawElements(gl.TRIANGLES, FACE_INDICES.length, gl.UNSIGNED_SHORT, 0);
    } else if (gl && !hasActiveIdentityRef.current) {
         gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // B. Canvas 2D Render (Debug Overlay)
    const ctx = overlayCanvasRef.current?.getContext('2d');
    if (ctx && overlayCanvasRef.current) {
        ctx.clearRect(0, 0, overlayCanvasRef.current.width, overlayCanvasRef.current.height);
        
        if (showMeshRef.current) {
            if (hasFace) drawDebugMesh(ctx, results.faceLandmarks, "#00ff41"); 
            if (results.poseLandmarks) drawDebugMesh(ctx, results.poseLandmarks, "#bc13fe", 4); 
            if (results.leftHandLandmarks) drawDebugMesh(ctx, results.leftHandLandmarks, "#00f3ff", 2); 
            if (results.rightHandLandmarks) drawDebugMesh(ctx, results.rightHandLandmarks, "#00f3ff", 2); 
        }
    }

  }, []);

  const drawDebugMesh = (ctx: CanvasRenderingContext2D, landmarks: Landmark[], color: string, skip: number = 0) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;
      for(let i=0; i<landmarks.length; i++) {
          if ((landmarks[i].visibility || 1) < 0.5) continue;
          if (skip > 0 && i % skip !== 0) continue;
          const x = (1 - landmarks[i].x) * w;
          const y = landmarks[i].y * h;
          ctx.rect(x, y, 2, 2);
      }
      ctx.fill();
  };

  // --- INIT ---
  useEffect(() => {
    initWebGL();
    
    const loadAI = async () => {
      let attempts = 0;
      while (!(window as any).Holistic && attempts < 100) await new Promise(r => setTimeout(r, 100));
      
      const holistic = new (window as any).Holistic({
        locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${file}`
      });

      holistic.setOptions({
        modelComplexity: 0, // Lite for speed
        smoothLandmarks: true,
        enableSegmentation: false,
        refineFaceLandmarks: false,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      holistic.onResults(onResults);
      holisticRef.current = holistic;
      setIsReady(true);
      setStatus("SYSTEM ONLINE. READY FOR INPUT.");
    };
    loadAI();
  }, [initWebGL, onResults]);

  // --- CAMERA ---
  const startCamera = async () => {
      try {
          // 640x480 is plenty for face tracking and much faster
          const stream = await navigator.mediaDevices.getUserMedia({ 
              video: { width: 640, height: 480, facingMode: "user" } 
          });
          if (webcamRef.current) {
              webcamRef.current.srcObject = stream;
              webcamRef.current.onloadedmetadata = () => {
                  webcamRef.current?.play();
                  requestRef.current = requestAnimationFrame(processFrame);
              };
          }
      } catch (e) { setStatus("CAMERA ACCESS DENIED"); }
  };

  const processFrame = async () => {
      if (webcamRef.current && holisticRef.current && !processingRef.current && webcamRef.current.readyState >= 2) {
          processingRef.current = true;
          try { await holisticRef.current.send({ image: webcamRef.current }); } 
          catch (e) { processingRef.current = false; }
      }
      requestRef.current = requestAnimationFrame(processFrame);
  };

  // --- UPLOAD HANDLER ---
  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files?.[0]) {
          const url = URL.createObjectURL(e.target.files[0]);
          const img = new Image();
          img.onload = () => {
              // Upload to WebGL Texture
              const gl = glRef.current;
              if (gl && textureRef.current) {
                  gl.bindTexture(gl.TEXTURE_2D, textureRef.current);
                  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
              }

              // Trigger Scan
              setIsScanning(true);
              setStatus("SCANNING TOPOLOGY...");
              processingRef.current = true;
              if(holisticRef.current) holisticRef.current.send({ image: img }).then(() => {
                 processingRef.current = false;
              });
          };
          img.src = url;
      }
  };

  return (
    <div className="min-h-screen bg-black text-neon-green font-mono flex flex-col">
      {/* HUD */}
      <div className="bg-gray-900 p-4 border-b border-neon-green/30 flex flex-col md:flex-row justify-between items-center z-10 gap-4">
          <div>
              <h1 className="text-xl font-bold tracking-widest italic">DAD-OPS: GL-CORE</h1>
              <div className="text-xs text-neon-green/70">WEBGL 2.0 ACCELERATED RIG</div>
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
                      ENGAGE OPTICS
                  </button>
              ) : (
                  <label className="bg-neon-blue text-black px-4 py-2 rounded font-bold cursor-pointer hover:bg-white transition-all">
                      UPLOAD TARGET
                      <input type="file" hidden onChange={handleUpload} accept="image/*" />
                  </label>
              )}
          </div>
      </div>

      {/* VIEWPORT */}
      <div className="flex-1 relative flex items-center justify-center bg-gray-950 overflow-hidden p-4">
          <video ref={webcamRef} className="absolute opacity-0 pointer-events-none" playsInline muted />
          
          {/* Main Container: Added explicit width and removed aspect-video reliance for sizing to prevent collapse */}
          <div className="relative border-2 border-neon-green/30 shadow-[0_0_50px_rgba(0,255,65,0.1)] bg-black rounded-lg overflow-hidden w-full max-w-5xl aspect-video">
              {/* LAYER 1: WebGL Projection (Bottom) - CHANGED to relative to prop open container */}
              <canvas ref={glCanvasRef} width={640} height={480} className="w-full h-full object-contain" />
              
              {/* LAYER 2: Debug Overlay (Top) - Remains absolute to sit on top */}
              <canvas ref={overlayCanvasRef} width={640} height={480} className="absolute inset-0 w-full h-full object-contain pointer-events-none" />

              {!hasActiveIdentity && webcamRef.current?.srcObject && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="text-center opacity-50 bg-black/50 p-8 rounded-xl border border-neon-green/20 backdrop-blur-sm">
                          <h2 className="text-4xl font-bold mb-2 text-neon-green">AWAITING TARGET</h2>
                          <p className="text-sm tracking-widest">UPLOAD IMAGE TO MAP TEXTURE</p>
                      </div>
                  </div>
              )}
          </div>
          
          <CommsPanel />
      </div>
    </div>
  );
};

export default App;