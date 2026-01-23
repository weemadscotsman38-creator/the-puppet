import { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { base64ToUint8Array, arrayBufferToBase64, float32ToInt16, int16ToFloat32 } from '../utils/audioUtils';

interface UseLiveMediaProps {
  onAudioLevel?: (level: number) => void;
}

export const useLiveMedia = ({ onAudioLevel }: UseLiveMediaProps) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Audio Context Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  // VAD / Token Saving Refs
  const thresholdRef = useRef<number>(0.01); // Default noise gate threshold
  const silenceFramesRef = useRef<number>(0);
  
  // Playback State
  const nextStartTimeRef = useRef<number>(0);
  
  // Session Ref
  const sessionRef = useRef<any>(null);

  const setMicThreshold = useCallback((val: number) => {
    thresholdRef.current = val;
  }, []);

  const disconnect = useCallback(() => {
    if (sessionRef.current) {
        try {
            // @ts-ignore
            if(sessionRef.current.close) sessionRef.current.close();
        } catch(e) {}
    }
    sessionRef.current = null;

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (inputSourceRef.current) {
      inputSourceRef.current.disconnect();
      inputSourceRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }

    setIsConnected(false);
    setIsConnecting(false);
  }, []);

  const connect = useCallback(async (voiceName: string, systemInstruction: string) => {
    if (isConnected || isConnecting) return;
    setIsConnecting(true);
    setError(null);

    try {
      // 1. Setup Audio Context
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContextClass({ sampleRate: 24000 }); // Output rate
      
      // CRITICAL: Resume audio context if suspended (Browser autoplay policy)
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      audioContextRef.current = ctx;
      nextStartTimeRef.current = ctx.currentTime;

      // 2. Setup Microphone Input
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: { 
            channelCount: 1, 
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true
        } 
      });
      streamRef.current = stream;

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      // 3. Connect to Gemini Live
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } }
            },
            systemInstruction: systemInstruction 
        },
        callbacks: {
            onopen: () => {
                console.log("Gemini Live Connected");
                setIsConnected(true);
                setIsConnecting(false);

                if (!audioContextRef.current) return;
                
                // Use a dedicated 16kHz context for input processing
                const inputCtx = new AudioContextClass({ sampleRate: 16000 });
                const source = inputCtx.createMediaStreamSource(stream);
                const processor = inputCtx.createScriptProcessor(4096, 1, 1);
                
                processor.onaudioprocess = (e) => {
                    const inputData = e.inputBuffer.getChannelData(0);
                    
                    // Metering & RMS
                    let sum = 0;
                    for(let i=0; i<inputData.length; i+=100) sum += inputData[i] * inputData[i];
                    const rms = Math.sqrt(sum / (inputData.length/100));

                    if(onAudioLevel) onAudioLevel(rms);

                    // VAD (Voice Activity Detection) to save tokens
                    const isTalking = rms > thresholdRef.current;
                    if (isTalking) {
                        silenceFramesRef.current = 0;
                    } else {
                        silenceFramesRef.current++;
                    }

                    // Hangover: Keep mic open for ~1s (4 frames @ 4096/16k) after talking stops
                    // This prevents cutting off the ends of words while saving tokens during long silences.
                    const shouldSend = isTalking || silenceFramesRef.current < 4;

                    if (shouldSend) {
                        // Convert to PCM Int16
                        const pcmData = float32ToInt16(inputData);
                        const base64Data = arrayBufferToBase64(pcmData.buffer);

                        sessionPromise.then(session => {
                            session.sendRealtimeInput({
                                media: {
                                    mimeType: 'audio/pcm;rate=16000',
                                    data: base64Data
                                }
                            });
                        });
                    }
                };

                source.connect(processor);
                processor.connect(inputCtx.destination);
                
                inputSourceRef.current = source;
                processorRef.current = processor;
            },
            onmessage: async (msg: LiveServerMessage) => {
                const serverContent = msg.serverContent;
                if (!serverContent) return;

                if (serverContent.interrupted) {
                    nextStartTimeRef.current = audioContextRef.current?.currentTime || 0;
                    return;
                }

                const modelTurn = serverContent.modelTurn;
                if (modelTurn && modelTurn.parts && modelTurn.parts.length > 0) {
                    const inlineData = modelTurn.parts[0].inlineData;
                    if (inlineData && inlineData.data) {
                        const pcmBytes = base64ToUint8Array(inlineData.data);
                        const pcmInt16 = new Int16Array(pcmBytes.buffer);
                        const float32 = int16ToFloat32(pcmInt16);
                        
                        if (!audioContextRef.current) return;
                        
                        const buffer = audioContextRef.current.createBuffer(1, float32.length, 24000);
                        buffer.copyToChannel(float32, 0);
                        
                        const source = audioContextRef.current.createBufferSource();
                        source.buffer = buffer;
                        source.connect(audioContextRef.current.destination);
                        
                        const now = audioContextRef.current.currentTime;
                        const startTime = Math.max(now, nextStartTimeRef.current);
                        source.start(startTime);
                        
                        nextStartTimeRef.current = startTime + buffer.duration;
                    }
                }
            },
            onclose: () => {
                setIsConnected(false);
            },
            onerror: (err) => {
                console.error(err);
                setError(err.message || "Connection Error");
                disconnect();
            }
        }
      });
      
      sessionRef.current = sessionPromise;

    } catch (err: any) {
        console.error(err);
        setError(err.message);
        setIsConnecting(false);
    }
  }, [disconnect, onAudioLevel]);

  return { connect, disconnect, isConnected, isConnecting, error, setMicThreshold };
};
