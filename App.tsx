import React, { useState, useCallback } from 'react';
import { analyzeImageForRigging } from './services/geminiService';
import { RiggingData, AppState, TelemetryData, RenderSettings } from './types';
import { RiggingDisplay } from './components/RiggingDisplay';
import { ThreeStage } from './components/ThreeStage';
import { TelemetryPanel } from './components/TelemetryPanel';
import { CommsPanel } from './components/CommsPanel';
import { SettingsPanel } from './components/SettingsPanel';

const App = () => {
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [riggingData, setRiggingData] = useState<RiggingData | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryData[]>([]);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Visualization Settings State
  const [renderSettings, setRenderSettings] = useState<RenderSettings>({
    opacity: 1.0,
    showWireframe: false,
    showPoints: false,
    smoothing: 0.1
  });

  // Handle File Upload
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setAppState(AppState.ANALYZING);
    setErrorMsg('');

    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64 = reader.result as string;
        try {
          const data = await analyzeImageForRigging(base64);
          setRiggingData(data);
          setAppState(AppState.RIGGING_COMPLETE);
        } catch (e) {
          console.error(e);
          setErrorMsg("Gemini Neural Link Failed. Invalid Bio-Data.");
          setAppState(AppState.ERROR);
        }
      };
      reader.readAsDataURL(file);
    } catch (e) {
      setErrorMsg("File Corrupted.");
      setAppState(AppState.ERROR);
    }
  };

  const startPuppetry = () => {
    setAppState(AppState.ACTIVE);
  };

  const handleRiggingUpdate = (newData: RiggingData) => {
    setRiggingData(newData);
  };

  const reset = () => {
    setAppState(AppState.IDLE);
    setRiggingData(null);
    setTelemetry([]);
  };

  const handleStatsUpdate = useCallback((confidence: number) => {
    setTelemetry(prev => {
        const newData = [...prev, {
            fps: 60, // Mock for now, usually calc delta
            latency: 16,
            trackingConfidence: confidence,
            meshVertices: 468,
            timestamp: Date.now()
        }];
        if (newData.length > 50) newData.shift();
        return newData;
    });
  }, []);

  return (
    <div className="min-h-screen bg-cyber-black text-neon-green selection:bg-neon-green selection:text-black font-mono flex flex-col">
      
      {/* Header */}
      <header className="p-6 border-b border-neon-green/20 flex justify-between items-center backdrop-blur-md sticky top-0 z-50">
        <h1 className="text-2xl font-black tracking-[0.2em] italic">
            CANN.ON.AI<span className="text-white not-italic text-sm ml-2 font-normal opacity-50">// RIGS_SYS v1.0</span>
        </h1>
        <div className="flex gap-4 text-xs">
           <span className={`px-2 py-1 border ${appState === AppState.ACTIVE ? 'border-neon-green bg-neon-green/10 animate-pulse' : 'border-gray-700 text-gray-500'}`}>
               LINK_STATUS: {appState}
           </span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 relative flex flex-col justify-center items-center overflow-hidden">
        
        {/* IDLE STATE: Upload */}
        {appState === AppState.IDLE && (
            <div className="text-center space-y-8 max-w-lg p-8 border border-gray-800 bg-cyber-gray/50 relative overflow-hidden group">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-neon-green to-transparent opacity-50 animate-pulse"></div>
                
                <div className="space-y-4">
                    <h2 className="text-4xl font-bold text-white mb-2">INITIATE UPLINK</h2>
                    <p className="text-gray-400 text-sm leading-relaxed">
                        Upload target bio-metric data (Image). <br/>
                        System will generate a neural control rig using Gemini Vision.
                    </p>
                </div>

                <div className="relative group cursor-pointer">
                    <input 
                        type="file" 
                        accept="image/*" 
                        onChange={handleFileUpload}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    />
                    <div className="border-2 border-dashed border-neon-green/50 p-12 transition-all group-hover:border-neon-green group-hover:bg-neon-green/5">
                        <div className="text-neon-blue font-bold text-xl mb-2">DRAG_DROP_TARGET</div>
                        <div className="text-xs text-gray-500 uppercase">Supported Formats: PNG, JPG, WEBP</div>
                    </div>
                </div>
            </div>
        )}

        {/* LOADING STATE */}
        {appState === AppState.ANALYZING && (
            <div className="text-center">
                <div className="w-16 h-16 border-4 border-neon-purple border-t-transparent rounded-full animate-spin mx-auto mb-6"></div>
                <div className="text-xl font-bold animate-pulse text-neon-purple">DECODING NEURAL PATHWAYS...</div>
                <div className="text-xs text-gray-500 mt-2">GEMINI 3.0 FLASH INFERENCE RUNNING</div>
            </div>
        )}

        {/* ERROR STATE */}
        {appState === AppState.ERROR && (
             <div className="text-center p-8 border border-alert-red bg-alert-red/10 max-w-md">
                <h3 className="text-2xl font-bold text-alert-red mb-4">CRITICAL FAILURE</h3>
                <p className="mb-6">{errorMsg}</p>
                <button onClick={reset} className="px-6 py-2 bg-alert-red text-black font-bold uppercase hover:bg-white">
                    System Reboot
                </button>
             </div>
        )}

        {/* RIGGING PREVIEW */}
        {appState === AppState.RIGGING_COMPLETE && riggingData && (
            <div className="w-full h-full flex flex-col justify-center items-center p-4">
                <div className="mb-4 text-center">
                    <h2 className="text-xl text-white">CONFIRM RIGGING MATRIX</h2>
                    <p className="text-xs text-gray-400">Drag points to refine mapping. Adjust visibility as needed.</p>
                </div>
                <RiggingDisplay 
                    data={riggingData} 
                    onUpdate={handleRiggingUpdate}
                    onConfirm={startPuppetry} 
                    onRetake={reset} 
                />
            </div>
        )}

        {/* ACTIVE STAGE */}
        {appState === AppState.ACTIVE && riggingData && (
            <div className="absolute inset-0">
                <ThreeStage 
                    riggingData={riggingData} 
                    settings={renderSettings}
                    onStatsUpdate={handleStatsUpdate}
                />
                
                {/* Visual Control Overlay */}
                <div className="absolute top-24 left-4 flex flex-col gap-2 z-50">
                    <button onClick={reset} className="bg-black/50 border border-red-500 text-red-500 px-4 py-2 text-xs hover:bg-red-500 hover:text-black transition-colors uppercase tracking-widest">
                        TERMINATE_LINK
                    </button>
                </div>

                {/* Comms Panel */}
                <CommsPanel />
                
                {/* Runtime Controls */}
                <SettingsPanel 
                    settings={renderSettings} 
                    onUpdate={setRenderSettings} 
                />

                <TelemetryPanel data={telemetry} />
            </div>
        )}

      </main>

      {/* Footer / Status Line */}
      <footer className="h-8 bg-black border-t border-gray-800 flex items-center px-4 text-[10px] text-gray-600 uppercase justify-between z-50">
         <div>SYSTEM_ID: 0x492193</div>
         <div className="flex gap-4">
            <span>MEM: OPTIMAL</span>
            <span>NET: SECURE</span>
            <span>GEMINI: CONNECTED</span>
         </div>
      </footer>

    </div>
  );
};

export default App;