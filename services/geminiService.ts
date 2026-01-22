import { GoogleGenAI, Type } from "@google/genai";
import { RiggingData } from "../types";

// Initialize Gemini Client
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const analyzeImageForRigging = async (base64Image: string): Promise<RiggingData> => {
  // Switched to gemini-3-flash-preview as it supports responseSchema (JSON mode) and multimodal input.
  // gemini-2.5-flash-image is primarily for generation and does not support JSON output.
  const model = "gemini-3-flash-preview"; 

  const prompt = `
    You are a biological rigging specialist. Analyze the input image to identify key facial landmarks for puppeteering.
    The image might contain a human, animal, fictional creature, or object.
    
    1. Identify the subject (e.g., "Cat", "Lizard", "Human", "Rock with face").
    2. Estimate the normalized 2D coordinates (0.0 to 1.0) for the following landmarks.
       Coordinate system: (0,0) is top-left, (1,1) is bottom-right.
       
       - Left Eye Center
       - Right Eye Center
       - Nose Tip
       - Mouth Center
       - Chin / Bottom of Jaw
       - Forehead / Top of Head
       
    If a landmark is not clearly visible, infer its position based on biological plausibility.
  `;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [
          { inlineData: { mimeType: "image/jpeg", data: base64Image.split(",")[1] } },
          { text: prompt }
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subject: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            landmarks: {
              type: Type.OBJECT,
              properties: {
                leftEye: { type: Type.ARRAY, items: { type: Type.NUMBER } }, // [x, y]
                rightEye: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                noseTip: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                mouthCenter: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                chin: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                forehead: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              required: ["leftEye", "rightEye", "noseTip", "mouthCenter", "chin", "forehead"]
            }
          }
        }
      }
    });

    const result = JSON.parse(response.text || "{}");

    if (!result.landmarks) {
      throw new Error("Failed to extract landmarks.");
    }

    const mapPoint = (pt: number[]) => ({ x: pt[0], y: pt[1] });

    return {
      rawImage: base64Image,
      detectedSubject: result.subject || "Unknown Entity",
      confidence: result.confidence || 0.85,
      leftEye: mapPoint(result.landmarks.leftEye),
      rightEye: mapPoint(result.landmarks.rightEye),
      noseTip: mapPoint(result.landmarks.noseTip),
      mouthCenter: mapPoint(result.landmarks.mouthCenter),
      chin: mapPoint(result.landmarks.chin),
      forehead: mapPoint(result.landmarks.forehead)
    };

  } catch (error) {
    console.error("Gemini Rigging Error:", error);
    throw error;
  }
};