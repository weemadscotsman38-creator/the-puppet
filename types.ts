export enum AppState {
  IDLE = 'IDLE',
  ANALYZING = 'ANALYZING',
  RIGGING_COMPLETE = 'RIGGING_COMPLETE',
  ACTIVE = 'ACTIVE',
  ERROR = 'ERROR'
}

export interface Landmark {
  x: number;
  y: number;
}

export interface RiggingData {
  leftEye: Landmark;
  rightEye: Landmark;
  noseTip: Landmark;
  mouthCenter: Landmark;
  chin: Landmark;
  forehead: Landmark;
  rawImage: string; // Base64
  detectedSubject?: string;
  confidence: number;
}

export interface TelemetryData {
  fps: number;
  latency: number;
  trackingConfidence: number;
  meshVertices: number;
  timestamp: number;
}

export interface RenderSettings {
  opacity: number;
  showWireframe: boolean;
  showPoints: boolean;
  smoothing: number;
}
