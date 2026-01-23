import React, { useState } from 'react';
import { RenderSettings } from '../types';

interface SettingsPanelProps {
  settings: RenderSettings;
  onUpdate: (settings: RenderSettings) => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({ settings, onUpdate }) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  const handleChange = (key: keyof RenderSettings, value: any) => {
    onUpdate({ ...settings, [key]: value });
  };

  return (
    <div className={`fixed bottom-0 left-0 md:bottom-4 md:left-4 w-full md:w-72 bg-cyber-black/95 md:bg-cyber-black/90 border-t md:border border-neon-green/30 backdrop-blur-md z-50 flex flex-col shadow-[0_0_20px_rgba(0,255,65,0.1)] transition-all duration-300 ${isCollapsed ? 'h-12' : 'max-h-[50vh] md:max-h-[60vh]'}`}>
      
      {/* Header / Toggle */}
      <div 
        className="flex justify-between items-center p-3 px-4 border-b border-neon-green/30 cursor-pointer hover:bg-white/5 active:bg-white/10 touch-manipulation"
        onClick={() => setIsCollapsed(!isCollapsed)}
      >
        <div className="text-xs font-bold text-neon-green tracking-widest">
            RIG_CONTROLS
        </div>
        <div className="text-[10px] text-gray-500 p-2">
            {isCollapsed ? '▲' : '▼'}
        </div>
      </div>

      {/* Scrollable Content */}
      {!isCollapsed && (
        <div className="p-4 space-y-6 md:space-y-4 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-neon-green scrollbar-track-black overscroll-contain">
            {/* Opacity Slider */}
            <div className="space-y-3 md:space-y-2">
                <div className="flex justify-between text-[10px] text-gray-400 uppercase">
                <span>Mesh Opacity</span>
                <span>{Math.round(settings.opacity * 100)}%</span>
                </div>
                <input 
                type="range" 
                min="0" 
                max="1" 
                step="0.05"
                value={settings.opacity}
                onChange={(e) => handleChange('opacity', parseFloat(e.target.value))}
                className="w-full accent-neon-green h-4 md:h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer touch-none"
                />
            </div>

            {/* Smoothing Slider */}
            <div className="space-y-3 md:space-y-2">
                <div className="flex justify-between text-[10px] text-gray-400 uppercase">
                <span>Motion Smoothing</span>
                <span>{(settings.smoothing * 100).toFixed(0)}ms</span>
                </div>
                <input 
                type="range" 
                min="0" 
                max="1" 
                step="0.1"
                value={settings.smoothing}
                onChange={(e) => handleChange('smoothing', parseFloat(e.target.value))}
                className="w-full accent-neon-blue h-4 md:h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer touch-none"
                />
            </div>

            {/* Toggles */}
            <div className="flex gap-3 pt-2">
                <button 
                onClick={() => handleChange('showWireframe', !settings.showWireframe)}
                className={`flex-1 py-4 md:py-3 text-[10px] font-bold uppercase border transition-all active:scale-95 touch-manipulation ${settings.showWireframe ? 'bg-neon-green text-black border-neon-green' : 'bg-transparent text-gray-500 border-gray-700 hover:border-neon-green'}`}
                >
                Wireframe
                </button>
                <button 
                onClick={() => handleChange('showPoints', !settings.showPoints)}
                className={`flex-1 py-4 md:py-3 text-[10px] font-bold uppercase border transition-all active:scale-95 touch-manipulation ${settings.showPoints ? 'bg-neon-blue text-black border-neon-blue' : 'bg-transparent text-gray-500 border-gray-700 hover:border-neon-blue'}`}
                >
                Points
                </button>
            </div>
            
            {/* Spacer for mobile safe area */}
            <div className="h-8 md:hidden"></div>
        </div>
      )}
    </div>
  );
};