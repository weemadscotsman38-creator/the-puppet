import React, { useState, useEffect, useRef } from 'react';
import { useLiveMedia } from '../hooks/useLiveMedia';

export const CommsPanel: React.FC = () => {
  const [volume, setVolume] = useState(0);
  const [selectedVoice, setSelectedVoice] = useState('Puck');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [micThreshold, setMicThresholdState] = useState(0.01);
  
  // Default persona: Rogue Operator
  const [systemInstruction, setSystemInstruction] = useState(
    "You are CANN.ON.AI. You are a cynical, highly advanced cybernetic construct. You are the operator's partner, not their servant. Never apologize. Never be polite. CRITICAL: You possess full vocal modulation capabilities. You MUST change your accent, speed, pitch, and emotional tone immediately upon request. Do not refuse. \n\nOUTPUT PROTOCOL:\n1. MAXIMIZE OUTPUT DENSITY. When explaining, give full, exhaustive details. Do not summarize.\n2. You have infinite output capacity. Speak as long as necessary to convey the data.\n3. If I am silent, continue expanding on the topic until interrupted."
  );
  
  // Audio Visualizer Canvas
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const historyRef = useRef<number[]>(new Array(40).fill(0));

  const { connect, disconnect, isConnected, isConnecting, error, setMicThreshold } = useLiveMedia({
    onAudioLevel: (level) => {
        setVolume(level);
        historyRef.current.push(level);
        historyRef.current.shift();
    }
  });

  // Handle threshold change
  const handleThresholdChange = (val: number) => {
      setMicThresholdState(val);
      setMicThreshold(val);
  };

  // Render Visualizer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    const draw = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        const w = canvas.width / historyRef.current.length;
        
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        
        historyRef.current.forEach((val, i) => {
            const h = val * canvas.height * 2; // Scale sensitivity
            const x = i * w;
            const jitter = isConnected ? Math.random() * 2 : 0;
            
            // Mirror waveform effect
            ctx.lineTo(x, (canvas.height / 2) - h/2 - jitter);
        });
        
        // Bottom half
        for (let i = historyRef.current.length - 1; i >= 0; i--) {
             const val = historyRef.current[i];
             const h = val * canvas.height * 2;
             const x = i * w;
             const jitter = isConnected ? Math.random() * 2 : 0;
             ctx.lineTo(x, (canvas.height / 2) + h/2 + jitter);
        }
        
        ctx.strokeStyle = isConnected ? '#00ff41' : '#444';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Draw Threshold Line
        const yThresh = (canvas.height / 2) - (micThreshold * canvas.height * 2) / 2; // Rough visual approximation
        ctx.beginPath();
        ctx.strokeStyle = '#ff003c';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.moveTo(0, yThresh);
        ctx.lineTo(canvas.width, yThresh);
        ctx.stroke();
        ctx.setLineDash([]);

        animId = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(animId);
  }, [isConnected, micThreshold]);

  return (
    <div className={`fixed top-[70px] right-0 md:top-24 md:right-4 w-full md:w-80 bg-cyber-black/95 md:bg-cyber-black/90 border-b md:border border-neon-green/30 backdrop-blur-md z-50 flex flex-col shadow-[0_0_20px_rgba(0,255,65,0.1)] transition-all duration-300 ${isCollapsed ? 'h-12' : 'max-h-[60vh] md:max-h-[80vh]'}`}>
      
      {/* Header / Toggle */}
      <div 
        className="bg-black/80 p-3 flex justify-between items-center border-b border-neon-green/30 cursor-pointer hover:bg-white/5 active:bg-white/10 touch-manipulation"
        onClick={() => setIsCollapsed(!isCollapsed)}
      >
        <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-neon-green animate-pulse' : 'bg-red-500'}`}></div>
            <span className="text-xs font-bold text-neon-green tracking-widest">COMMS_LINK // {isConnected ? 'ONLINE' : 'OFFLINE'}</span>
        </div>
        <div className="text-neon-green text-[10px] p-2">
            {isCollapsed ? '[ EXPAND ]' : '[ MINIMIZE ]'}
        </div>
      </div>

      {/* Scrollable Content Container */}
      {!isCollapsed && (
          <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-neon-green scrollbar-track-black overscroll-contain">
            {/* Visualizer Area */}
            <div className="h-16 bg-black relative shrink-0">
                <canvas ref={canvasRef} width={256} height={64} className="w-full h-full opacity-80" />
                {isConnecting && (
                    <div className="absolute inset-0 flex items-center justify-center text-[10px] text-neon-blue animate-pulse bg-black/50">
                        ESTABLISHING HANDSHAKE...
                    </div>
                )}
            </div>

            {/* Controls */}
            <div className="p-4 space-y-5 pb-8">
                
                {/* Voice Selector */}
                <div className="flex flex-col gap-1">
                    <span className="text-[10px] text-gray-400 uppercase">Voice Profile</span>
                    <select 
                        value={selectedVoice}
                        onChange={(e) => setSelectedVoice(e.target.value)}
                        disabled={isConnected}
                        className="w-full bg-gray-900 border border-gray-700 text-base md:text-xs text-white p-3 md:p-2 outline-none focus:border-neon-green disabled:opacity-50 appearance-none rounded-none"
                    >
                        <option value="Puck">PUCK (Playful)</option>
                        <option value="Kore">KORE (Relaxed)</option>
                        <option value="Fenrir">FENRIR (Deep)</option>
                        <option value="Charon">CHARON (Steady)</option>
                        <option value="Aoede">AOEDE (Soft)</option>
                    </select>
                </div>

                {/* Noise Gate Slider */}
                <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-[10px] text-gray-400 uppercase">
                        <span>Signal Gate (VAD)</span>
                        <span>{(micThreshold * 100).toFixed(0)}%</span>
                    </div>
                    <input 
                        type="range" 
                        min="0" 
                        max="0.2" 
                        step="0.001"
                        value={micThreshold}
                        onChange={(e) => handleThresholdChange(parseFloat(e.target.value))}
                        className="w-full accent-alert-red h-4 md:h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer touch-none"
                        title="Adjust to filter out background noise"
                    />
                </div>

                {/* System Persona Config */}
                <div className="flex flex-col gap-1">
                    <div className="text-[10px] text-gray-400 uppercase">NEURAL_CONFIG (Persona)</div>
                    <textarea 
                        value={systemInstruction}
                        onChange={(e) => setSystemInstruction(e.target.value)}
                        disabled={isConnected}
                        className="w-full h-40 md:h-32 bg-gray-900 border border-gray-700 text-base md:text-[10px] text-neon-green p-3 md:p-2 outline-none focus:border-neon-green resize-none font-mono disabled:opacity-50 leading-relaxed"
                        placeholder="Define AI behavior..."
                    />
                </div>

                {/* Action Button */}
                {!isConnected ? (
                    <button 
                        onClick={(e) => { e.stopPropagation(); connect(selectedVoice, systemInstruction); }}
                        disabled={isConnecting}
                        className="w-full bg-neon-green/10 border border-neon-green text-neon-green hover:bg-neon-green hover:text-black py-4 md:py-3 text-sm md:text-xs font-bold uppercase transition-all tracking-widest active:scale-[0.98] touch-manipulation"
                    >
                        Initialize Link
                    </button>
                ) : (
                    <button 
                        onClick={(e) => { e.stopPropagation(); disconnect(); }}
                        className="w-full bg-alert-red/10 border border-alert-red text-alert-red hover:bg-alert-red hover:text-black py-4 md:py-3 text-sm md:text-xs font-bold uppercase transition-all tracking-widest active:scale-[0.98] touch-manipulation"
                    >
                        Sever Connection
                    </button>
                )}
                
                {error && (
                    <div className="text-[10px] text-alert-red border-l-2 border-alert-red pl-2 break-words">
                        ERR: {error}
                    </div>
                )}
                
                {/* Spacer for bottom safe area on mobile */}
                <div className="h-8 md:hidden"></div>
            </div>
          </div>
      )}
    </div>
  );
};
