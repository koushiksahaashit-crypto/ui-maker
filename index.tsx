/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, Modality } from '@google/genai';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

import { Artifact, Session, ComponentVariation } from './types';
import { INITIAL_PLACEHOLDERS } from './constants';
import { generateId, downloadFile } from './utils';

import DottedGlowBackground from './components/DottedGlowBackground';
import ArtifactCard from './components/ArtifactCard';
import SideDrawer from './components/SideDrawer';
import { 
    ThinkingIcon, 
    CodeIcon, 
    SparklesIcon, 
    ArrowLeftIcon, 
    ArrowRightIcon, 
    ArrowUpIcon, 
    GridIcon,
    TerminalIcon,
    LayersIcon,
    PaletteIcon,
    GlobeIcon,
    CopyIcon,
    CheckIcon,
    ImageIcon,
    VideoIcon,
    MicIcon,
    SearchIcon,
    BrainIcon,
    UploadIcon
} from './components/Icons';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function App() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionIndex, setCurrentSessionIndex] = useState<number>(-1);
  const [focusedArtifactIndex, setFocusedArtifactIndex] = useState<number | null>(null);
  const [isCopied, setIsCopied] = useState<boolean>(false);
  
  const [mode, setMode] = useState<'ui' | 'image' | 'video' | 'audio' | 'analysis'>('ui');
  const [thinkingMode, setThinkingMode] = useState(false);
  const [lagPhaseActive, setLagPhaseActive] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  const [selectedSize, setSelectedSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [selectedAspectRatio, setSelectedAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [selectedVoice, setSelectedVoice] = useState('Kore');
  const [uploadedFile, setUploadedFile] = useState<{ data: string; mimeType: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  
  const [inputValue, setInputValue] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [placeholders, setPlaceholders] = useState<string[]>(INITIAL_PLACEHOLDERS);
  
  const [drawerState, setDrawerState] = useState<{
      isOpen: boolean;
      mode: 'code' | 'variations' | 'export' | null;
      title: string;
      data: any; 
  }>({ isOpen: false, mode: null, title: '', data: null });

  const [componentVariations, setComponentVariations] = useState<ComponentVariation[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const gridScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
      inputRef.current?.focus();
  }, []);

  // Cycle placeholders
  useEffect(() => {
      const interval = setInterval(() => {
          setPlaceholderIndex(prev => (prev + 1) % placeholders.length);
      }, 4000);
      return () => clearInterval(interval);
  }, [placeholders.length]);

  // Dynamic placeholder generation on load
  useEffect(() => {
      const fetchDynamicPlaceholders = async () => {
          try {
              const apiKey = process.env.API_KEY;
              if (!apiKey) return;
              const ai = new GoogleGenAI({ apiKey });
              const response = await ai.models.generateContent({
                  model: 'gemini-3-flash-preview',
                  contents: { 
                      role: 'user', 
                      parts: [{ 
                          text: 'Generate 10 creative, short, diverse UI component prompts in a "Cyber-Minimalism" or "Futuristic Dark Glass" style. Return ONLY a raw JSON array of strings.' 
                      }] 
                  }
              });
              const text = response.text || '[]';
              const jsonMatch = text.match(/\[[\s\S]*\]/);
              if (jsonMatch) {
                  const newPlaceholders = JSON.parse(jsonMatch[0]);
                  if (Array.isArray(newPlaceholders) && newPlaceholders.length > 0) {
                      setPlaceholders(prev => [...prev, ...newPlaceholders]);
                  }
              }
          } catch (e) {
              console.warn("Silently failed to fetch dynamic placeholders", e);
          }
      };
      setTimeout(fetchDynamicPlaceholders, 2000);
  }, []);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64Data = e.target?.result as string;
      const [mimeType, data] = base64Data.split(';base64,');
      setUploadedFile({
        data,
        mimeType: mimeType.split(':')[1]
      });
      setIsUploading(false);
    };
    reader.readAsDataURL(file);
  };

  const parseJsonStream = async function* (responseStream: AsyncGenerator<{ text: string }>) {
      let buffer = '';
      for await (const chunk of responseStream) {
          const text = chunk.text;
          if (typeof text !== 'string') continue;
          buffer += text;
          let braceCount = 0;
          let start = buffer.indexOf('{');
          while (start !== -1) {
              braceCount = 0;
              let end = -1;
              for (let i = start; i < buffer.length; i++) {
                  if (buffer[i] === '{') braceCount++;
                  else if (buffer[i] === '}') braceCount--;
                  if (braceCount === 0 && i > start) {
                      end = i;
                      break;
                  }
              }
              if (end !== -1) {
                  const jsonString = buffer.substring(start, end + 1);
                  try {
                      yield JSON.parse(jsonString);
                      buffer = buffer.substring(end + 1);
                      start = buffer.indexOf('{');
                  } catch (e) {
                      start = buffer.indexOf('{', start + 1);
                  }
              } else {
                  break; 
              }
          }
      }
  };

  const handleGenerateVariations = useCallback(async () => {
    const currentSession = sessions[currentSessionIndex];
    if (!currentSession || focusedArtifactIndex === null) return;
    const currentArtifact = currentSession.artifacts[focusedArtifactIndex];

    setIsLoading(true);
    setComponentVariations([]);
    setDrawerState({ isOpen: true, mode: 'variations', title: 'Variations', data: currentArtifact.id });

    try {
        const apiKey = process.env.API_KEY;
        if (!apiKey) throw new Error("API_KEY is not configured.");
        const ai = new GoogleGenAI({ apiKey });

        const prompt = `
You are a master UI/UX designer specializing in "Futuristic Cyber-Minimalism" and "Hyper-Animated Dark Glass" aesthetics.
Generate 3 RADICAL CONCEPTUAL VARIATIONS of: "${currentSession.prompt}".
${lagPhaseActive ? '- IMPLEMENT A "LAG PHASE" ANIMATION: Add a subtle, intentional stutter or delayed reaction effect to interactive elements.' : ''}

**VISUAL DNA:**
- Midnight & Neon palette (slate-950, electric blue, cyan, deep purple).
- Glassmorphism (frosted glass, backdrop-blur-2xl, thin semi-transparent white borders).
- Fluid shapes (rounded-3xl, pill-shaped buttons).
- Hyper-animated (floating, breathing, pulsing).

Required JSON Output Format (stream ONE object per line):
\`{ "name": "Persona Name", "content": "..." }\`
        `.trim();

        const responseStream = await ai.models.generateContentStream({
            model: 'gemini-3-flash-preview',
             contents: [{ parts: [{ text: prompt }], role: 'user' }],
             config: { temperature: 1.2 }
        });

        for await (const variation of parseJsonStream(responseStream)) {
            if (variation.name && variation.content) {
                setComponentVariations(prev => [...prev, variation]);
            }
        }
    } catch (e: any) {
        console.error("Error generating variations:", e);
    } finally {
        setIsLoading(false);
    }
  }, [sessions, currentSessionIndex, focusedArtifactIndex]);

  const applyVariation = (content: string) => {
      if (focusedArtifactIndex === null) return;
      setSessions(prev => prev.map((sess, i) => 
          i === currentSessionIndex ? {
              ...sess,
              artifacts: sess.artifacts.map((art, j) => 
                j === focusedArtifactIndex ? { ...art, content, status: 'complete' } : art
              )
          } : sess
      ));
      setDrawerState(s => ({ ...s, isOpen: false }));
  };

  const handleShowCode = () => {
      const currentSession = sessions[currentSessionIndex];
      if (currentSession && focusedArtifactIndex !== null) {
          const artifact = currentSession.artifacts[focusedArtifactIndex];
          setDrawerState({ isOpen: true, mode: 'code', title: 'Source Code', data: artifact.content });
      }
  };

  const handleCopyCode = () => {
      const currentSession = sessions[currentSessionIndex];
      if (currentSession && focusedArtifactIndex !== null) {
          const artifact = currentSession.artifacts[focusedArtifactIndex];
          navigator.clipboard.writeText(artifact.content);
          setIsCopied(true);
          setTimeout(() => setIsCopied(false), 2000);
      }
  };

  const handleExportMenu = () => {
      const currentSession = sessions[currentSessionIndex];
      if (currentSession && focusedArtifactIndex !== null) {
          const artifact = currentSession.artifacts[focusedArtifactIndex];
          setDrawerState({ isOpen: true, mode: 'export', title: 'Export Options', data: artifact });
      }
  };

  const handleAnalyzeMVP = async () => {
      const currentSession = sessions[currentSessionIndex];
      if (currentSession && focusedArtifactIndex !== null) {
          const artifact = currentSession.artifacts[focusedArtifactIndex];
          setInputValue(`Provide a detailed architectural breakdown and MVP summary for this UI component: "${artifact.styleName}". Explain the user flow, technical choices, and how to scale it.`);
          setMode('analysis');
          setFocusedArtifactIndex(null);
          // Auto-submit would be nice, but let's let the user see the prompt first
      }
  };

  const exportStandalone = () => {
      if (drawerState.mode !== 'export' || !drawerState.data) return;
      const artifact = drawerState.data as Artifact;
      const fullHtml = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${artifact.styleName || 'Cyber-Minimalism Component'}</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <script>
        tailwind.config = {
            theme: {
                extend: {
                    colors: {
                        midnight: '#020617',
                        neon: {
                            blue: '#00f2ff',
                            purple: '#bc13fe',
                        }
                    },
                    fontFamily: {
                        sans: ['Inter', 'sans-serif'],
                        mono: ['JetBrains Mono', 'monospace'],
                    }
                }
            }
        }
    </script>
    <style>
        body { 
            background-color: #020617; 
            color: #e2e8f0; 
            font-family: 'Inter', sans-serif; 
            margin: 0;
            padding: 2rem;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
        }
    </style>
</head>
<body>
    ${artifact.content}
</body>
</html>
      `.trim();
      downloadFile(fullHtml, `${artifact.styleName?.toLowerCase().replace(/\s+/g, '-') || 'component'}.html`, 'text/html');
  };

  const exportRaw = () => {
      if (drawerState.mode !== 'export' || !drawerState.data) return;
      const artifact = drawerState.data as Artifact;
      downloadFile(artifact.content, `${artifact.styleName?.toLowerCase().replace(/\s+/g, '-') || 'component'}-raw.html`, 'text/html');
  };

  const exportSeparate = () => {
      if (drawerState.mode !== 'export' || !drawerState.data) return;
      const artifact = drawerState.data as Artifact;
      
      // HTML file
      const htmlContent = `
<!-- 
  Requires Tailwind CSS.
  Add the following to your tailwind.config.js:
  theme: {
    extend: {
      colors: {
        midnight: '#020617',
        neon: { blue: '#00f2ff', purple: '#bc13fe' }
      }
    }
  }
-->
<div class="cyber-minimalism-component">
    ${artifact.content}
</div>
      `.trim();
      
      // CSS file
      const cssContent = `
/* 
  Cyber-Minimalism Component Styles
  This component uses Tailwind CSS. 
  
  Tailwind Config Extension:
  {
    theme: {
      extend: {
        colors: {
          midnight: '#020617',
          neon: { blue: '#00f2ff', purple: '#bc13fe' }
        }
      }
    }
  }
*/
@tailwind base;
@tailwind components;
@tailwind utilities;

.cyber-minimalism-component {
  background-color: #020617;
  color: #e2e8f0;
  font-family: 'Inter', sans-serif;
}
      `.trim();

      downloadFile(htmlContent, `${artifact.styleName?.toLowerCase().replace(/\s+/g, '-')}.html`, 'text/html');
      setTimeout(() => {
          downloadFile(cssContent, `${artifact.styleName?.toLowerCase().replace(/\s+/g, '-')}.css`, 'text/css');
      }, 100);
  };

  const handleSendMessage = useCallback(async (manualPrompt?: string) => {
    const promptToUse = manualPrompt || inputValue;
    const trimmedInput = promptToUse.trim();
    
    if (!trimmedInput || isLoading) return;
    if (!manualPrompt) setInputValue('');

    setIsLoading(true);
    const baseTime = Date.now();
    const sessionId = generateId();

    const placeholderArtifacts: Artifact[] = Array(mode === 'ui' ? 3 : 1).fill(null).map((_, i) => ({
        id: `${sessionId}_${i}`,
        type: mode,
        styleName: 'Synthesizing...',
        content: '',
        status: 'streaming',
        metadata: {
            thinking: thinkingMode ? 'HIGH' : undefined,
            lagPhase: lagPhaseActive,
            voice: mode === 'audio' ? selectedVoice : undefined
        }
    }));

    const newSession: Session = {
        id: sessionId,
        prompt: trimmedInput,
        timestamp: baseTime,
        artifacts: placeholderArtifacts
    };

    setSessions(prev => [...prev, newSession]);
    setCurrentSessionIndex(sessions.length); 
    setFocusedArtifactIndex(null); 

    try {
        const apiKey = process.env.API_KEY;
        if (!apiKey) throw new Error("API_KEY is not configured.");
        const ai = new GoogleGenAI({ apiKey });

        if (mode === 'ui') {
            const stylePrompt = `
Generate 3 distinct, highly evocative design directions for: "${trimmedInput}".
Adopt the "Futuristic Cyber-Minimalism" aesthetic.

**DIRECTIONS:**
- Direction 1: "Midnight Glass" (Deep dark, heavy blur, sharp edges).
- Direction 2: "Neon Pulse" (Glowing highlights, organic motion, breathing UI).
- Direction 3: "Cyber-Minimalist" (Ultra-clean, high-contrast, data-focused).

Return ONLY a raw JSON array of 3 *NEW*, creative names for these directions (e.g. ["Bioluminescent Neural Grid", "Atmospheric Glass Portal", "Neon Pulse Interface"]).
            `.trim();

            const styleResponse = await ai.models.generateContent({
                model: 'gemini-3-flash-preview',
                contents: { role: 'user', parts: [{ text: stylePrompt }] }
            });

            let generatedStyles: string[] = [];
            const styleText = styleResponse.text || '[]';
            const jsonMatch = styleText.match(/\[[\s\S]*\]/);
            
            if (jsonMatch) {
                try {
                    generatedStyles = JSON.parse(jsonMatch[0]);
                } catch (e) {
                    console.warn("Failed to parse styles, using fallbacks");
                }
            }

            if (!generatedStyles || generatedStyles.length < 3) {
                generatedStyles = [
                    "Midnight Glass Portal",
                    "Neon Pulse Interface",
                    "Cyber-Minimalist Grid"
                ];
            }
            
            generatedStyles = generatedStyles.slice(0, 3);

            setSessions(prev => prev.map(s => {
                if (s.id !== sessionId) return s;
                return {
                    ...s,
                    artifacts: s.artifacts.map((art, i) => ({
                        ...art,
                        styleName: generatedStyles[i]
                    }))
                };
            }));

                const generateArtifact = async (artifact: Artifact, styleInstruction: string) => {
                try {
                    const prompt = `
You are Flash UI, a master of the "Futuristic Cyber-Minimalism" aesthetic.
Create a stunning, high-fidelity UI component for: "${trimmedInput}".
${lagPhaseActive ? 'IMPORTANT: Incorporate a "Lag Phase" in the visual feedback—interactive elements should have a deliberate, high-fidelity delayed response.' : ''}

**CONCEPTUAL DIRECTION: ${styleInstruction}**

**VISUAL EXECUTION RULES:**
1. **Palette**: Use pitch blacks, slate-950, and deep space blues. Use electric blue, cyan, and deep purple highlights.
2. **Texture**: Use glassmorphism (backdrop-blur-2xl, thin semi-transparent white borders).
3. **Shapes**: Use rounded-3xl corners and pill-shaped buttons.
4. **Motion**: Include floating, breathing, and pulsing animations.
5. **Typography**: Use Inter for UI and JetBrains Mono for data.

Return ONLY RAW HTML. No markdown fences. Use Tailwind CSS for styling.
              `.trim();
              
                    const responseStream = await ai.models.generateContentStream({
                        model: thinkingMode ? 'gemini-3.1-pro-preview' : 'gemini-3-flash-preview',
                        contents: [{ parts: [{ text: prompt }], role: "user" }],
                        config: {
                            thinkingConfig: thinkingMode ? { thinkingLevel: "HIGH" } : undefined
                        } as any
                    });

                    let accumulatedHtml = '';
                    for await (const chunk of responseStream) {
                        const text = chunk.text;
                        if (typeof text === 'string') {
                            accumulatedHtml += text;
                            setSessions(prev => prev.map(sess => 
                                sess.id === sessionId ? {
                                    ...sess,
                                    artifacts: sess.artifacts.map(art => 
                                        art.id === artifact.id ? { ...art, content: accumulatedHtml } : art
                                    )
                                } : sess
                            ));
                        }
                    }
                    
                    let finalHtml = accumulatedHtml.trim();
                    if (finalHtml.startsWith('```html')) finalHtml = finalHtml.substring(7).trimStart();
                    if (finalHtml.startsWith('```')) finalHtml = finalHtml.substring(3).trimStart();
                    if (finalHtml.endsWith('```')) finalHtml = finalHtml.substring(0, finalHtml.length - 3).trimEnd();

                    setSessions(prev => prev.map(sess => 
                        sess.id === sessionId ? {
                            ...sess,
                            artifacts: sess.artifacts.map(art => 
                                art.id === artifact.id ? { ...art, content: finalHtml, status: finalHtml ? 'complete' : 'error' } : art
                            )
                        } : sess
                    ));

                } catch (e: any) {
                    console.error('Error generating artifact:', e);
                    setSessions(prev => prev.map(sess => 
                        sess.id === sessionId ? {
                            ...sess,
                            artifacts: sess.artifacts.map(art => 
                                art.id === artifact.id ? { ...art, content: `<div style="color: #ff6b6b; padding: 20px;">Error: ${e.message}</div>`, status: 'error' } : art
                            )
                        } : sess
                    ));
                }
            };

            await Promise.all(placeholderArtifacts.map((art, i) => generateArtifact(art, generatedStyles[i])));
        } else if (mode === 'image') {
            const isPro = trimmedInput.toLowerCase().includes('pro') || selectedSize !== '1K';
            const model = isPro ? 'gemini-3-pro-image-preview' : 'gemini-3.1-flash-image-preview';
            
            const response = await ai.models.generateContent({
                model,
                contents: { parts: [{ text: trimmedInput }] },
                config: {
                    imageConfig: {
                        imageSize: selectedSize
                    }
                } as any
            });

            let imageData = '';
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData) {
                    imageData = part.inlineData.data;
                    break;
                }
            }

            setSessions(prev => prev.map(sess => 
                sess.id === sessionId ? {
                    ...sess,
                    artifacts: sess.artifacts.map(art => 
                        art.id === placeholderArtifacts[0].id ? { 
                            ...art, 
                            content: imageData, 
                            status: imageData ? 'complete' : 'error',
                            styleName: isPro ? 'Nano Banana Pro' : 'Nano Banana 2',
                            metadata: { size: selectedSize }
                        } : art
                    )
                } : sess
            ));
        } else if (mode === 'video') {
            if (!uploadedFile) throw new Error("Please upload a photo to animate.");

            let operation = await ai.models.generateVideos({
                model: 'veo-3.1-fast-generate-preview',
                prompt: trimmedInput,
                image: {
                    imageBytes: uploadedFile.data,
                    mimeType: uploadedFile.mimeType
                },
                config: {
                    numberOfVideos: 1,
                    resolution: '720p',
                    aspectRatio: selectedAspectRatio
                }
            });

            while (!operation.done) {
                await new Promise(resolve => setTimeout(resolve, 5000));
                operation = await (ai.operations as any).getVideosOperation({ operation: operation });
            }

            const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
            if (!downloadLink) throw new Error("Video generation failed.");

            setSessions(prev => prev.map(sess => 
                sess.id === sessionId ? {
                    ...sess,
                    artifacts: sess.artifacts.map(art => 
                        art.id === placeholderArtifacts[0].id ? { 
                            ...art, 
                            content: downloadLink, 
                            status: 'complete',
                            styleName: 'Veo Animation',
                            metadata: { aspectRatio: selectedAspectRatio }
                        } : art
                    )
                } : sess
            ));
        } else if (mode === 'audio') {
            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash-preview-tts",
                contents: [{ parts: [{ text: trimmedInput }] }],
                config: {
                    responseModalities: [Modality.AUDIO],
                    speechConfig: {
                        voiceConfig: {
                            prebuiltVoiceConfig: { voiceName: selectedVoice },
                        },
                    },
                },
            });

            const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            
            setSessions(prev => prev.map(sess => 
                sess.id === sessionId ? {
                    ...sess,
                    artifacts: sess.artifacts.map(art => 
                        art.id === placeholderArtifacts[0].id ? { 
                            ...art, 
                            content: base64Audio || '', 
                            status: base64Audio ? 'complete' : 'error',
                            styleName: `TTS (${selectedVoice})`,
                            metadata: { voice: selectedVoice }
                        } : art
                    )
                } : sess
            ));
        } else if (mode === 'analysis') {
            const parts: any[] = [{ text: trimmedInput }];
            if (uploadedFile) {
                parts.push({
                    inlineData: {
                        data: uploadedFile.data,
                        mimeType: uploadedFile.mimeType
                    }
                });
            }

            const response = await ai.models.generateContent({
                model: 'gemini-3.1-pro-preview',
                contents: { parts },
                config: {
                    thinkingConfig: thinkingMode ? { thinkingLevel: "HIGH" } : undefined
                } as any
            });

            const analysisResult = response.text || '';
            
            setSessions(prev => prev.map(sess => 
                sess.id === sessionId ? {
                    ...sess,
                    artifacts: sess.artifacts.map(art => 
                        art.id === placeholderArtifacts[0].id ? { 
                            ...art, 
                            content: analysisResult, 
                            status: analysisResult ? 'complete' : 'error',
                            styleName: thinkingMode ? 'Deep Analysis' : 'Neural Analysis',
                            metadata: { thinking: thinkingMode ? 'HIGH' : 'OFF' }
                        } : art
                    )
                } : sess
            ));
        }

    } catch (e: any) {
        console.error("Fatal error in generation process", e);
        setSessions(prev => prev.map(sess => 
            sess.id === sessionId ? {
                ...sess,
                artifacts: sess.artifacts.map(art => 
                    art.status === 'streaming' ? { ...art, content: `Error: ${e.message}`, status: 'error' } : art
                )
            } : sess
        ));
    } finally {
        setIsLoading(false);
        setUploadedFile(null);
        setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [inputValue, isLoading, sessions.length, mode, thinkingMode, selectedSize, selectedAspectRatio, selectedVoice, uploadedFile]);

  const handleSurpriseMe = () => {
      const currentPrompt = placeholders[placeholderIndex];
      setInputValue(currentPrompt);
      handleSendMessage(currentPrompt);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !isLoading) {
      event.preventDefault();
      handleSendMessage();
    } else if (event.key === 'Tab' && !inputValue && !isLoading) {
        event.preventDefault();
        setInputValue(placeholders[placeholderIndex]);
    }
  };

  const nextItem = useCallback(() => {
      if (focusedArtifactIndex !== null) {
          if (focusedArtifactIndex < 2) setFocusedArtifactIndex(focusedArtifactIndex + 1);
      } else {
          if (currentSessionIndex < sessions.length - 1) setCurrentSessionIndex(currentSessionIndex + 1);
      }
  }, [currentSessionIndex, sessions.length, focusedArtifactIndex]);

  const prevItem = useCallback(() => {
      if (focusedArtifactIndex !== null) {
          if (focusedArtifactIndex > 0) setFocusedArtifactIndex(focusedArtifactIndex - 1);
      } else {
           if (currentSessionIndex > 0) setCurrentSessionIndex(currentSessionIndex - 1);
      }
  }, [currentSessionIndex, focusedArtifactIndex]);

  const isLoadingDrawer = isLoading && drawerState.mode === 'variations' && componentVariations.length === 0;
  const hasStarted = sessions.length > 0 || isLoading;
  const currentSession = sessions[currentSessionIndex];

  let canGoBack = false;
  let canGoForward = false;

  if (hasStarted) {
      if (focusedArtifactIndex !== null) {
          canGoBack = focusedArtifactIndex > 0;
          canGoForward = focusedArtifactIndex < (currentSession?.artifacts.length || 0) - 1;
      } else {
          canGoBack = currentSessionIndex > 0;
          canGoForward = currentSessionIndex < sessions.length - 1;
      }
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden flex flex-col">
        <DottedGlowBackground />

        {/* Header */}
        <header className="fixed top-0 left-0 right-0 z-50 p-6 flex justify-between items-center pointer-events-none">
          <motion.div 
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex items-center gap-3 pointer-events-auto"
          >
            <div className="w-10 h-10 glass-panel flex items-center justify-center neon-glow overflow-hidden">
              <img 
                src="https://storage.googleapis.com/static.antigravity.dev/user-content/slice_ashit_logo.png" 
                alt="Slice Ashit Logo" 
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight neon-text leading-none">Cyber-Minimalism</h1>
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-mono">Neural Interface v2.5</p>
            </div>
          </motion.div>

          <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex items-center gap-3 pointer-events-auto"
          >
            <div className="w-8 h-8 rounded-full border border-white/10 overflow-hidden neon-glow">
              <img 
                src="https://storage.googleapis.com/static.antigravity.dev/user-content/slice_ashit_avatar.png" 
                alt="Slice Ashit Avatar" 
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
            <a 
              href="https://x.com/slicelifeof_ashit" 
              target="_blank" 
              rel="noreferrer" 
              className="pill-button pill-button-secondary text-xs"
            >
              @slicelifeof_ashit
            </a>
          </motion.div>
        </header>

        <SideDrawer 
            isOpen={drawerState.isOpen} 
            onClose={() => setDrawerState(s => ({...s, isOpen: false}))} 
            title={drawerState.title}
        >
            {isLoadingDrawer && (
                 <div className="flex flex-col items-center justify-center gap-4 py-20">
                     <ThinkingIcon /> 
                     <p className="text-slate-400 font-mono text-sm animate-pulse uppercase tracking-widest">Synthesizing variations</p>
                 </div>
            )}

            {drawerState.mode === 'code' && (
                <div className="relative group">
                  <div className="absolute -inset-0.5 bg-gradient-to-r from-neon-blue to-neon-purple rounded-xl blur opacity-20 group-hover:opacity-40 transition duration-1000"></div>
                  <pre className="relative glass-panel p-6 overflow-x-auto no-scrollbar font-mono text-xs leading-relaxed text-slate-300">
                    <code>{drawerState.data}</code>
                  </pre>
                </div>
            )}
            
            {drawerState.mode === 'variations' && (
                <div className="space-y-6">
                    {componentVariations.map((v, i) => (
                         <motion.div 
                            key={i} 
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: i * 0.1 }}
                            className="glass-panel overflow-hidden group cursor-pointer hover:border-neon-blue/30 transition-all" 
                            onClick={() => applyVariation(v.content)}
                          >
                             <div className="h-48 bg-midnight/40 relative">
                                 <iframe 
                                    srcDoc={v.content} 
                                    title={v.name} 
                                    className="w-[400%] h-[400%] border-none pointer-events-none scale-[0.25] origin-top-left" 
                                    sandbox="allow-scripts allow-same-origin" 
                                  />
                                  <div className="absolute inset-0 bg-transparent group-hover:bg-neon-blue/5 transition-colors" />
                             </div>
                             <div className="p-4 border-t border-white/5 flex items-center justify-between">
                                <span className="text-sm font-medium text-slate-300">{v.name}</span>
                                <ArrowRightIcon />
                             </div>
                         </motion.div>
                    ))}
                </div>
            )}
            
            {drawerState.mode === 'export' && (
                <div className="space-y-6">
                    {/* Live Preview Area */}
                    {drawerState.data?.type === 'ui' && (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <h4 className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-mono">Live Preview</h4>
                                <div className="flex gap-1">
                                    <div className="w-1 h-1 rounded-full bg-neon-blue animate-pulse" />
                                    <div className="w-1 h-1 rounded-full bg-neon-purple animate-pulse delay-75" />
                                </div>
                            </div>
                            <div className="glass-panel h-64 overflow-hidden relative group neon-glow bg-midnight/40">
                                <iframe
                                    srcDoc={`
                                        <!DOCTYPE html>
                                        <html>
                                        <head>
                                            <script src="https://cdn.tailwindcss.com"></script>
                                            <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
                                            <style>
                                                body { 
                                                    margin: 0; 
                                                    background: #020617; 
                                                    display: flex; 
                                                    justify-content: center; 
                                                    align-items: center; 
                                                    min-height: 100vh; 
                                                    padding: 2rem;
                                                    color: #e2e8f0;
                                                    font-family: 'Inter', sans-serif;
                                                    overflow: auto;
                                                }
                                                .content-wrapper {
                                                    transform: scale(${previewScale});
                                                    transform-origin: center;
                                                    transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                                                }
                                                ::-webkit-scrollbar { width: 4px; }
                                                ::-webkit-scrollbar-track { background: transparent; }
                                                ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
                                            </style>
                                        </head>
                                        <body>
                                            <div class="content-wrapper">
                                                ${drawerState.data.content}
                                            </div>
                                        </body>
                                        </html>
                                    `}
                                    title="export-preview"
                                    className="w-full h-full border-none"
                                    sandbox="allow-scripts allow-same-origin"
                                />
                                <div className="absolute inset-0 pointer-events-none border border-white/5 rounded-xl" />
                            </div>

                            {/* Preview Scale Slider */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-[10px] uppercase tracking-widest text-slate-500 font-mono">Preview Scale</label>
                                    <span className="text-[10px] text-neon-blue font-mono">{Math.round(previewScale * 100)}%</span>
                                </div>
                                <input 
                                    type="range" 
                                    min="0.5" 
                                    max="2" 
                                    step="0.1" 
                                    value={previewScale} 
                                    onChange={(e) => setPreviewScale(parseFloat(e.target.value))}
                                    className="w-full h-1 bg-white/5 rounded-lg appearance-none cursor-pointer accent-neon-blue"
                                />
                            </div>
                        </div>
                    )}
                    
                    <p className="text-sm text-slate-400 leading-relaxed">
                        Choose your preferred format to export the <span className="text-neon-blue font-medium">"{drawerState.data?.styleName}"</span> component.
                    </p>
                    
                    <div className="grid gap-4">
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                                setInputValue(`Generate a Node.js Express backend for the "${drawerState.data?.styleName}" component. Include API endpoints for all interactive elements.`);
                                setMode('analysis');
                                setDrawerState(s => ({ ...s, isOpen: false }));
                            }}
                            className="glass-panel p-6 text-left border-neon-blue/20 hover:border-neon-blue/50 transition-all group bg-neon-blue/5"
                        >
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="font-semibold text-neon-blue">Generate Backend Logic</h3>
                                <TerminalIcon className="text-neon-blue" />
                            </div>
                            <p className="text-xs text-slate-400">Create a production-ready server implementation to power this UI.</p>
                        </motion.button>
                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={exportStandalone}
                            className="glass-panel p-6 text-left hover:border-neon-blue/30 transition-all group"
                        >
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="font-semibold text-slate-200 group-hover:text-neon-blue transition-colors">Standalone HTML</h3>
                                <GlobeIcon />
                            </div>
                            <p className="text-xs text-slate-500">Single file with Tailwind CDN and fonts included. Ready to preview.</p>
                        </motion.button>

                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={exportSeparate}
                            className="glass-panel p-6 text-left hover:border-neon-purple/30 transition-all group"
                        >
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="font-semibold text-slate-200 group-hover:text-neon-purple transition-colors">Separate Files</h3>
                                <LayersIcon />
                            </div>
                            <p className="text-xs text-slate-500">Downloads .html and .css files separately for integration into your project.</p>
                        </motion.button>

                        <motion.button
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={exportRaw}
                            className="glass-panel p-6 text-left hover:border-white/20 transition-all group"
                        >
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="font-semibold text-slate-200 group-hover:text-white transition-colors">Raw HTML Snippet</h3>
                                <CodeIcon />
                            </div>
                            <p className="text-xs text-slate-500">Just the component code without any wrapper or external dependencies.</p>
                        </motion.button>
                    </div>
                </div>
            )}
        </SideDrawer>

        <main className="flex-1 relative flex items-center justify-center p-6 lg:p-12">
            <AnimatePresence mode="wait">
                {!hasStarted ? (
                    <motion.div 
                        key="empty-state"
                        initial={{ opacity: 0, scale: 0.9, filter: 'blur(20px)' }}
                        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                        exit={{ opacity: 0, scale: 1.1, filter: 'blur(20px)' }}
                        className="text-center space-y-8 max-w-2xl"
                    >
                        <div className="space-y-4">
                            <motion.h2 
                                initial={{ y: 20, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                transition={{ delay: 0.2 }}
                                className="text-6xl lg:text-8xl font-black tracking-tighter neon-text"
                            >
                                FLASH AI
                            </motion.h2>
                            <motion.p 
                                initial={{ y: 20, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                transition={{ delay: 0.3 }}
                                className="text-xl lg:text-2xl text-slate-400 font-light tracking-tight"
                            >
                                Neural interface for rapid UI synthesis
                            </motion.p>
                        </div>
                        
                        <motion.div 
                            initial={{ y: 20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            transition={{ delay: 0.4 }}
                            className="flex flex-wrap justify-center gap-4"
                        >
                            <button 
                                className="pill-button pill-button-primary" 
                                onClick={handleSurpriseMe} 
                                disabled={isLoading}
                            >
                                <SparklesIcon /> Surprise Me
                            </button>
                            <button 
                                className="pill-button pill-button-secondary" 
                                onClick={() => inputRef.current?.focus()}
                            >
                                <TerminalIcon /> Start Prompting
                            </button>
                        </motion.div>
                    </motion.div>
                ) : (
                    <motion.div 
                        key="content-state"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="w-full h-full flex flex-col items-center justify-center"
                    >
                        <div className={cn(
                            "w-full max-w-7xl h-full transition-all duration-700 ease-in-out",
                            focusedArtifactIndex !== null ? "scale-95 opacity-50 blur-sm pointer-events-none" : "scale-100 opacity-100"
                        )}>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 h-full items-center">
                                {currentSession?.artifacts.map((artifact, aIndex) => (
                                    <div key={artifact.id} className="h-[50vh] md:h-[60vh]">
                                        <ArtifactCard 
                                            artifact={artifact}
                                            isFocused={focusedArtifactIndex === aIndex}
                                            onClick={() => setFocusedArtifactIndex(aIndex)}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Focused View */}
                        <AnimatePresence>
                            {focusedArtifactIndex !== null && (
                                <motion.div 
                                    initial={{ opacity: 0, scale: 0.8, y: 100 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.8, y: 100 }}
                                    className="fixed inset-0 z-[100] p-6 lg:p-12 flex flex-col items-center justify-center"
                                >
                                    <div 
                                        className="absolute inset-0 bg-midnight/80 backdrop-blur-xl" 
                                        onClick={() => setFocusedArtifactIndex(null)}
                                    />
                                    
                                    <div className="relative w-full max-w-6xl h-full flex flex-col gap-6">
                                        <div className="flex-1 glass-panel overflow-hidden neon-glow">
                                            <iframe
                                                srcDoc={currentSession?.artifacts[focusedArtifactIndex].content}
                                                title="focused-artifact"
                                                className="w-full h-full border-none"
                                                sandbox="allow-scripts allow-same-origin"
                                            />
                                        </div>

                                        {/* Action Bar */}
                                        <motion.div 
                                            initial={{ y: 20, opacity: 0 }}
                                            animate={{ y: 0, opacity: 1 }}
                                            className="glass-panel p-4 flex flex-wrap items-center justify-between gap-4"
                                        >
                                            <div className="flex items-center gap-4">
                                                <button 
                                                    onClick={() => setFocusedArtifactIndex(null)}
                                                    className="pill-button pill-button-secondary py-2"
                                                >
                                                    <GridIcon /> Grid
                                                </button>
                                                <div className="h-6 w-px bg-white/10" />
                                                <p className="text-sm font-medium text-slate-400 hidden sm:block">
                                                    {currentSession?.prompt}
                                                </p>
                                            </div>

                                            <div className="flex items-center gap-3">
                                                <button 
                                                    onClick={handleGenerateVariations} 
                                                    disabled={isLoading}
                                                    className="pill-button pill-button-secondary py-2"
                                                >
                                                    <LayersIcon /> Variations
                                                </button>
                                                <button 
                                                    onClick={handleAnalyzeMVP}
                                                    className="pill-button pill-button-secondary py-2 border-neon-purple/30 text-neon-purple hover:bg-neon-purple/5"
                                                >
                                                    <BrainIcon /> Analyze MVP
                                                </button>
                                                <button 
                                                    onClick={handleShowCode}
                                                    className="pill-button pill-button-secondary py-2"
                                                >
                                                    <CodeIcon /> Source
                                                </button>
                                                <button 
                                                    onClick={handleCopyCode}
                                                    className={cn(
                                                        "pill-button py-2 transition-all duration-300",
                                                        isCopied ? "pill-button-primary bg-emerald-500/20 border-emerald-500/50" : "pill-button-secondary"
                                                    )}
                                                >
                                                    {isCopied ? <CheckIcon /> : <CopyIcon />}
                                                    {isCopied ? 'Copied' : 'Copy'}
                                                </button>
                                                <button 
                                                    className="pill-button pill-button-primary py-2"
                                                    onClick={handleExportMenu}
                                                >
                                                    <PaletteIcon /> Export
                                                </button>
                                            </div>
                                        </motion.div>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
            </AnimatePresence>
        </main>

        {/* Floating Input */}
        <footer className="fixed bottom-0 left-0 right-0 p-8 flex flex-col items-center z-[150] pointer-events-none">
            <motion.div 
                initial={{ y: 100 }}
                animate={{ y: 0 }}
                className="w-full max-w-2xl pointer-events-auto space-y-4"
            >
                {/* Mode & Options Selector */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                    <div className="glass-panel p-1 flex items-center gap-1">
                        {[
                            { id: 'ui', icon: <GridIcon />, label: 'UI' },
                            { id: 'image', icon: <ImageIcon />, label: 'Image' },
                            { id: 'video', icon: <VideoIcon />, label: 'Video' },
                            { id: 'audio', icon: <MicIcon />, label: 'TTS' },
                            { id: 'analysis', icon: <SearchIcon />, label: 'Analyze' },
                        ].map((m) => (
                            <button
                                key={m.id}
                                onClick={() => setMode(m.id as any)}
                                className={cn(
                                    "px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 transition-all",
                                    mode === m.id ? "bg-white text-midnight" : "text-slate-500 hover:bg-white/5"
                                )}
                            >
                                {m.icon} {m.label}
                            </button>
                        ))}
                    </div>

                    <div className="glass-panel p-1 flex items-center gap-1">
                        <button
                            onClick={() => setThinkingMode(!thinkingMode)}
                            className={cn(
                                "px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 transition-all",
                                thinkingMode ? "bg-neon-purple text-white neon-glow" : "text-slate-500 hover:bg-white/5"
                            )}
                        >
                            <BrainIcon /> Thinking
                        </button>
                        <button
                            onClick={() => setLagPhaseActive(!lagPhaseActive)}
                            className={cn(
                                "px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 transition-all",
                                lagPhaseActive ? "bg-neon-blue text-white neon-glow" : "text-slate-500 hover:bg-white/5"
                            )}
                        >
                            <TerminalIcon /> Lag Phase
                        </button>
                    </div>

                    {mode === 'audio' && (
                        <div className="glass-panel p-1 flex items-center gap-1">
                            {['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'].map(voice => (
                                <button
                                    key={voice}
                                    onClick={() => setSelectedVoice(voice)}
                                    className={cn(
                                        "px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all",
                                        selectedVoice === voice ? "bg-white text-midnight" : "text-slate-500 hover:bg-white/5"
                                    )}
                                >
                                    {voice}
                                </button>
                            ))}
                        </div>
                    )}

                    {mode === 'image' && (
                        <div className="glass-panel p-1 flex items-center gap-1">
                            {['1K', '2K', '4K'].map((s) => (
                                <button
                                    key={s}
                                    onClick={() => setSelectedSize(s as any)}
                                    className={cn(
                                        "px-3 py-1.5 rounded-full text-[10px] font-bold transition-all",
                                        selectedSize === s ? "bg-white text-midnight" : "text-slate-500 hover:bg-white/5"
                                    )}
                                >
                                    {s}
                                </button>
                            ))}
                        </div>
                    )}

                    {mode === 'video' && (
                        <div className="glass-panel p-1 flex items-center gap-1">
                            {['16:9', '9:16'].map((ar) => (
                                <button
                                    key={ar}
                                    onClick={() => setSelectedAspectRatio(ar as any)}
                                    className={cn(
                                        "px-3 py-1.5 rounded-full text-[10px] font-bold transition-all",
                                        selectedAspectRatio === ar ? "bg-white text-midnight" : "text-slate-500 hover:bg-white/5"
                                    )}
                                >
                                    {ar}
                                </button>
                            ))}
                        </div>
                    )}

                    {mode === 'audio' && (
                        <div className="glass-panel p-1 flex items-center gap-1">
                            {['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'].map((v) => (
                                <button
                                    key={v}
                                    onClick={() => setSelectedVoice(v)}
                                    className={cn(
                                        "px-3 py-1.5 rounded-full text-[10px] font-bold transition-all",
                                        selectedVoice === v ? "bg-white text-midnight" : "text-slate-500 hover:bg-white/5"
                                    )}
                                >
                                    {v}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className={cn(
                    "glass-panel p-2 flex items-center gap-3 transition-all duration-300",
                    isLoading ? "border-neon-blue/30 neon-glow" : "focus-within:border-white/20"
                )}>
                    <div className="flex-1 relative flex items-center pl-4">
                        <label className="cursor-pointer text-slate-500 hover:text-white transition-colors">
                            <UploadIcon />
                            <input type="file" className="hidden" onChange={handleFileUpload} accept="image/*,video/*" />
                        </label>
                        <div className="h-6 w-px bg-white/10 mx-2" />
                        <input 
                            ref={inputRef}
                            type="text" 
                            value={inputValue} 
                            onChange={(e) => setInputValue(e.target.value)} 
                            onKeyDown={handleKeyDown} 
                            disabled={isLoading} 
                            placeholder={
                                isLoading ? "Synthesizing neural pathways..." : 
                                uploadedFile ? `File attached: ${uploadedFile.mimeType}` :
                                placeholders[placeholderIndex]
                            }
                            className="w-full bg-transparent border-none outline-none py-3 px-3 text-slate-200 placeholder:text-slate-600 font-medium"
                        />
                        {isLoading && (
                            <div className="absolute right-0 top-1/2 -translate-y-1/2 pr-4">
                                <ThinkingIcon />
                            </div>
                        )}
                    </div>
                    <button 
                        className={cn(
                            "w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300",
                            (inputValue.trim() || uploadedFile) && !isLoading ? "bg-white text-midnight hover:neon-glow" : "bg-white/5 text-slate-600"
                        )}
                        onClick={() => handleSendMessage()} 
                        disabled={isLoading || (!inputValue.trim() && !uploadedFile)}
                    >
                        <ArrowUpIcon />
                    </button>
                </div>
            </motion.div>
        </footer>

        {/* Navigation Handles */}
        <AnimatePresence>
            {hasStarted && !isLoading && (
                <>
                    {canGoBack && (
                        <motion.button 
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 0.5, x: 0 }}
                            whileHover={{ opacity: 1 }}
                            className="fixed left-4 top-1/2 -translate-y-1/2 p-4 text-slate-400 hover:text-white z-50"
                            onClick={prevItem}
                        >
                            <ArrowLeftIcon />
                        </motion.button>
                    )}
                    {canGoForward && (
                        <motion.button 
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 0.5, x: 0 }}
                            whileHover={{ opacity: 1 }}
                            className="fixed right-4 top-1/2 -translate-y-1/2 p-4 text-slate-400 hover:text-white z-50"
                            onClick={nextItem}
                        >
                            <ArrowRightIcon />
                        </motion.button>
                    )}
                </>
            )}
        </AnimatePresence>
    </div>
  );
}

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<React.StrictMode><App /></React.StrictMode>);
}
