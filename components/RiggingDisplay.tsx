import React, { useState, useRef, useEffect } from 'react';
import { RiggingData, Landmark } from '../types';

interface RiggingDisplayProps {
  data: RiggingData;
  onUpdate: (data: RiggingData) => void;
  onConfirm: () => void;
  onRetake: () => void;
}

export const RiggingDisplay: React.FC<RiggingDisplayProps> = ({ data, onUpdate, onConfirm, onRetake }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activePoint, setActivePoint] = useState<keyof RiggingData | null>(null);
  const [overlayOpacity, setOverlayOpacity] = useState(0.4);

  // Handle Dragging
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!activePoint || !containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));

      // Create a new data object with the updated landmark
      const newData = { ...data, [activePoint]: { x, y } };
      onUpdate(newData);
    };

    const handleMouseUp = () => {
      setActivePoint(null);
    };

    if (activePoint) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [activePoint, data, onUpdate]);

  const renderMarker = (key: keyof RiggingData, label: string, color: string = 'bg-neon-green') => {
    const point = data[key] as Landmark;
    if (!point || typeof point.x !== 'number') return null;

    const isActive = activePoint === key;

    return (
      <div
        key={key}
        className="absolute w-6 h-6 -ml-3 -mt-3 group cursor-move z-20"
        style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
        onMouseDown={(e) => {
          e.preventDefault();
          setActivePoint(key);
        }}
      >
        {/* Precise Center Dot */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-1 bg-white rounded-full z-30 pointer-events-none" />
        
        {/* Outer Glow / Grabber - Opacity Controlled */}
        <div 
            className={`w-full h-full rounded-full border border-white/50 transition-all duration-75 
                ${isActive ? 'bg-white/40 scale-150 shadow-[0_0_15px_rgba(255,255,255,0.8)]' : `${color} border-black shadow-[0_0_5px_rgba(0,255,65,0.5)]`}`}
            style={{ opacity: isActive ? 1 : overlayOpacity }}
        />

        {/* Label Tooltip - Hidden when dragging to clear view */}
        {!isActive && overlayOpacity > 0.2 && (
            <div 
                className="hidden group-hover:block absolute top-6 left-1/2 -translate-x-1/2 whitespace-nowrap bg-black/80 border border-neon-green/50 text-neon-green text-[10px] px-2 py-1 z-40 pointer-events-none"
                style={{ opacity: overlayOpacity }}
            >
            {label}
            </div>
        )}
      </div>
    );
  };

  return (
    <div className="relative w-full max-w-2xl mx-auto border-2 border-neon-green bg-cyber-gray p-1 flex flex-col">
        {/* Header Control Bar */}
        <div className="flex justify-between items-center bg-black p-2 border-b border-neon-green/30 mb-1">
             <div className="bg-neon-green text-black px-2 py-1 text-xs font-bold">
                RIG_EDIT // {data.detectedSubject?.toUpperCase() || "UNKNOWN"}
            </div>
            <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-500 uppercase">Overlay Visibility</span>
                <input 
                    type="range" 
                    min="0" 
                    max="1" 
                    step="0.1" 
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                    className="w-24 accent-neon-green h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer"
                />
            </div>
        </div>
        
        {/* Interactive Image Area */}
        <div 
            ref={containerRef}
            className="relative w-full aspect-square bg-black overflow-hidden group select-none cursor-crosshair"
        >
            <img 
                src={data.rawImage} 
                alt="Rig Target" 
                className="w-full h-full object-contain pointer-events-none select-none"
                draggable={false}
            />
            
            {/* SVG Overlay for connection lines - Opacity Controlled */}
            <svg 
                className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-200"
                style={{ opacity: overlayOpacity * 0.6 }}
            >
                <line x1={`${data.leftEye.x * 100}%`} y1={`${data.leftEye.y * 100}%`} x2={`${data.noseTip.x * 100}%`} y2={`${data.noseTip.y * 100}%`} stroke="#00ff41" strokeWidth="1" />
                <line x1={`${data.rightEye.x * 100}%`} y1={`${data.rightEye.y * 100}%`} x2={`${data.noseTip.x * 100}%`} y2={`${data.noseTip.y * 100}%`} stroke="#00ff41" strokeWidth="1" />
                <line x1={`${data.noseTip.x * 100}%`} y1={`${data.noseTip.y * 100}%`} x2={`${data.mouthCenter.x * 100}%`} y2={`${data.mouthCenter.y * 100}%`} stroke="#00ff41" strokeWidth="1" />
                <line x1={`${data.mouthCenter.x * 100}%`} y1={`${data.mouthCenter.y * 100}%`} x2={`${data.chin.x * 100}%`} y2={`${data.chin.y * 100}%`} stroke="#00ff41" strokeWidth="1" />
                <line x1={`${data.leftEye.x * 100}%`} y1={`${data.leftEye.y * 100}%`} x2={`${data.rightEye.x * 100}%`} y2={`${data.rightEye.y * 100}%`} stroke="#00ff41" strokeDasharray="4" strokeWidth="1" />
            </svg>

            {renderMarker('leftEye', 'L_OPTIC')}
            {renderMarker('rightEye', 'R_OPTIC')}
            {renderMarker('noseTip', 'OLFACTORY', 'bg-neon-blue')}
            {renderMarker('mouthCenter', 'VOCAL', 'bg-alert-red')}
            {renderMarker('chin', 'MANDIBLE')}
            {renderMarker('forehead', 'CRANIAL')}
        </div>

        <div className="flex gap-4 p-4 bg-cyber-black border-t border-neon-green/30">
             <button onClick={onRetake} className="flex-1 border border-alert-red text-alert-red hover:bg-alert-red hover:text-black py-3 text-sm font-bold tracking-widest transition-colors uppercase">
                Abort / Retake
            </button>
            <div className="flex-1 text-center text-[10px] text-gray-500 flex flex-col justify-center">
                DRAG POINTS TO ADJUST<br/>
                USE SLIDER TO HIDE GUIDES
            </div>
            <button onClick={onConfirm} className="flex-1 bg-neon-green text-black hover:bg-white py-3 text-sm font-bold tracking-widest transition-colors uppercase">
                Engage Neural Link
            </button>
        </div>
    </div>
  );
};
