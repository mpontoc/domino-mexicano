
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export async function explainRules() {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: "Explique brevemente as regras básicas do Dominó Mexicano em português para jogadores iniciantes. Use tópicos curtos.",
    });
    return response.text;
  } catch (error) {
    return "O objetivo é ser o primeiro a descartar todas as peças. Se não conseguir jogar, compre uma peça e coloque um marcador no seu trem.";
  }
}

export async function detectDominoPips(base64Image: string) {
  try {
    // Corrected contents structure to use { parts: [...] } as per guidelines
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image,
            },
          },
          {
            text: "Identify exactly ONE domino piece in this photo. Count the total pips (dots). For example, if it is a double 11, the total is 22. Return JSON only.",
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            totalPips: {
              type: Type.INTEGER,
              description: "Soma total dos pontos da peça.",
            },
            explanation: {
              type: Type.STRING,
              description: "Breve explicação (ex: '11 + 11 = 22').",
            }
          },
          required: ["totalPips", "explanation"],
        },
        systemInstruction: "Você é um contador de pontos de dominó. Responda apenas com o JSON solicitado.",
        temperature: 0.1,
      }
    });
    
    const text = response.text;
    if (!text) return { total: 0, notes: "Sem resposta" };
    
    const data = JSON.parse(text);
    return {
      total: Number(data.totalPips) || 0,
      notes: data.explanation || ""
    };
  } catch (error) {
    console.error("Erro na análise Gemini:", error);
    return { total: 0, notes: "Erro na API" };
  }
}
