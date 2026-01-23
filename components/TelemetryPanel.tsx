import React from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { TelemetryData } from '../types';

interface TelemetryPanelProps {
  data: TelemetryData[];
}

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({ data }) => {
  return (
    <div className="hidden md:flex absolute bottom-4 right-4 w-64 h-32 bg-cyber-black/90 border border-neon-green/30 backdrop-blur-sm p-2 z-40 pointer-events-none flex-col shadow-[0_0_20px_rgba(0,255,65,0.05)]">
      <div className="flex justify-between text-xs text-neon-green mb-1 font-mono uppercase">
        <span>Sys.Sync</span>
        <span>{data.length > 0 ? data[data.length - 1].fps : 0} FPS</span>
      </div>
      
      <div className="flex-1 w-full min-h-[80px]">
        <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
            <defs>
                <linearGradient id="colorConf" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00ff41" stopOpacity={0.8}/>
                <stop offset="95%" stopColor="#00ff41" stopOpacity={0}/>
                </linearGradient>
            </defs>
            <XAxis hide dataKey="timestamp" />
            <YAxis hide domain={[0, 1]} />
            <Tooltip 
                contentStyle={{ backgroundColor: '#000', border: '1px solid #00ff41' }}
                itemStyle={{ color: '#00ff41' }}
                labelStyle={{ display: 'none' }}
                isAnimationActive={false}
            />
            <Area 
                type="monotone" 
                dataKey="trackingConfidence" 
                stroke="#00ff41" 
                fillOpacity={1} 
                fill="url(#colorConf)" 
                isAnimationActive={false}
            />
            </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};