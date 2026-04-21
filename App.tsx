
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Player, GameState, ROUND_LABELS } from './types';
import Button from './components/Button';
import { detectDominoPips } from './services/geminiService';

interface ScannedPiece {
  id: string;
  value: number;
  notes: string;
  image: string;
}

interface CapturedPhoto {
  id: string;
  dataUrl: string;
}

const App: React.FC = () => {
  const initialState: GameState = {
    players: [],
    currentRound: 0,
    isStarted: false,
    cachedRules: '',
  };

  const [gameState, setGameState] = useState<GameState>(() => {
    const saved = localStorage.getItem('mexiscore_state');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return { ...initialState, ...parsed };
      } catch (e) {
        return initialState;
      }
    }
    return initialState;
  });
  
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('mexiscore_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>(() => {
    const saved = localStorage.getItem('mexiscore_captured_photos');
    try {
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  const [scannedResults, setScannedResults] = useState<ScannedPiece[]>(() => {
    const saved = localStorage.getItem('mexiscore_scanned_results');
    try {
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  const [editingRound, setEditingRound] = useState<number | null>(() => {
    const saved = localStorage.getItem('mexiscore_editing_round');
    return saved ? JSON.parse(saved) : null;
  });

  const [roundScores, setRoundScores] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem('mexiscore_round_scores');
    try {
      return saved ? JSON.parse(saved) : {};
    } catch { return {}; }
  });

  const [isCameraOpen, setIsCameraOpen] = useState(() => {
    return localStorage.getItem('mexiscore_camera_open') === 'true';
  });

  const [scannerStep, setScannerStep] = useState<'capturing' | 'preview'>(() => {
    return (localStorage.getItem('mexiscore_scanner_step') as 'capturing' | 'preview') || 'capturing';
  });

  const [newPlayerName, setNewPlayerName] = useState('');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [batchProgress, setBatchProgress] = useState(0);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // --- Persistência de Estados ---
  useEffect(() => {
    localStorage.setItem('mexiscore_state', JSON.stringify(gameState));
  }, [gameState]);

  useEffect(() => {
    try {
      if (capturedPhotos.length === 0) {
        localStorage.removeItem('mexiscore_captured_photos');
      } else {
        localStorage.setItem('mexiscore_captured_photos', JSON.stringify(capturedPhotos));
      }
    } catch (e) {
      if (capturedPhotos.length > 1) {
        setCapturedPhotos(prev => prev.slice(1));
      }
    }
  }, [capturedPhotos]);

  useEffect(() => {
    try {
      if (scannedResults.length === 0) {
        localStorage.removeItem('mexiscore_scanned_results');
      } else {
        localStorage.setItem('mexiscore_scanned_results', JSON.stringify(scannedResults));
      }
    } catch (e) {
      console.warn("Quota excedida.");
    }
  }, [scannedResults]);

  useEffect(() => {
    localStorage.setItem('mexiscore_editing_round', JSON.stringify(editingRound));
    localStorage.setItem('mexiscore_round_scores', JSON.stringify(roundScores));
    localStorage.setItem('mexiscore_camera_open', isCameraOpen.toString());
    localStorage.setItem('mexiscore_scanner_step', scannerStep);
  }, [editingRound, roundScores, isCameraOpen, scannerStep]);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('mexiscore_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // --- Lógica de Câmera e Scanner ---
  const attachStream = useCallback(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    
    if (video && stream) {
      if (video.srcObject !== stream) {
        video.srcObject = stream;
      }
      
      // play() retorna uma Promise que deve ser tratada para evitar erros de interrupção
      if (video.paused) {
        video.play().catch(e => {
          // Ignora AbortError que ocorre quando o carregamento é interrompido intencionalmente
          if (e.name !== 'AbortError') {
            console.warn("Erro ao iniciar reprodução de vídeo:", e);
          }
        });
      }
    }
  }, []);

  const openCamera = async () => {
    if (!isOnline) { alert("Conexão necessária para o scanner."); return; }
    setScannerStep('capturing');
    setIsCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'environment', width: { ideal: 1024 }, height: { ideal: 768 } } 
      });
      streamRef.current = stream;
      attachStream();
    } catch (err) {
      console.error("Erro ao acessar câmera:", err);
      alert("Erro ao acessar câmera. Verifique as permissões.");
      setIsCameraOpen(false);
    }
  };

  const closeCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraOpen(false);
    setCapturedPhotos([]);
    setScannedResults([]);
    setIsProcessingBatch(false);
    setBatchProgress(0);
    setScannerStep('capturing');
    localStorage.removeItem('mexiscore_captured_photos');
    localStorage.removeItem('mexiscore_scanned_results');
    localStorage.removeItem('mexiscore_scanner_step');
    localStorage.removeItem('mexiscore_camera_open');
  }, []);

  useEffect(() => {
    if (isCameraOpen && scannerStep === 'capturing') {
      if (!streamRef.current) {
        openCamera();
      } else {
        attachStream();
      }
    }
  }, [isCameraOpen, scannerStep, attachStream]);

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current || isProcessingBatch) return;
    
    setFlashActive(true);
    setTimeout(() => setFlashActive(false), 100);

    const canvas = canvasRef.current;
    const video = videoRef.current;
    
    const maxWidth = 800; 
    const scale = Math.min(1, maxWidth / (video.videoWidth || 1024));
    canvas.width = (video.videoWidth || 1024) * scale;
    canvas.height = (video.videoHeight || 768) * scale;
    
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.5); 
      setCapturedPhotos(prev => [...prev, { id: crypto.randomUUID(), dataUrl }]);
    }
  };

  const startBatchProcessing = async () => {
    if (capturedPhotos.length === 0) return;
    setScannerStep('preview');
    setIsProcessingBatch(true);
    setBatchProgress(0);
    
    const results: ScannedPiece[] = [];
    for (let i = 0; i < capturedPhotos.length; i++) {
      const photo = capturedPhotos[i];
      try {
        const result = await detectDominoPips(photo.dataUrl.split(',')[1]);
        if (result) {
          results.push({
            id: photo.id,
            value: result.total,
            notes: result.notes,
            image: photo.dataUrl
          });
        }
      } catch (e) {
        console.error("Erro na análise:", e);
      }
      setBatchProgress(Math.round(((i + 1) / capturedPhotos.length) * 100));
    }
    
    setScannedResults(results);
    setIsProcessingBatch(false);
  };

  const applyTotalToPlayer = (playerId: string) => {
    const total = scannedResults.reduce((acc, curr) => acc + curr.value, 0);
    const targetRound = editingRound !== null ? editingRound : gameState.currentRound;
    const newScores = { ...roundScores };
    
    if (editingRound === null) {
      gameState.players.forEach(p => {
        newScores[p.id] = (p.scores[targetRound] ?? '').toString();
      });
    }
    
    const currentVal = parseInt(newScores[playerId] || "0", 10) || 0;
    newScores[playerId] = (currentVal + total).toString();
    
    setRoundScores(newScores);
    if (editingRound === null) {
      setEditingRound(targetRound);
    }
    
    setScannedResults([]);
    setCapturedPhotos([]);
    closeCamera();
  };

  const openScoreModal = (roundIdx: number) => {
    const initialScores: Record<string, string> = {};
    gameState.players.forEach(p => {
      initialScores[p.id] = (p.scores[roundIdx] ?? '').toString();
    });
    setRoundScores(initialScores);
    setEditingRound(roundIdx);
  };

  const saveRoundScores = () => {
    if (editingRound === null) return;
    setGameState(prev => {
      const newPlayers = prev.players.map(p => ({
        ...p,
        scores: p.scores.map((s, idx) => {
          if (idx === editingRound) {
            const val = roundScores[p.id];
            return val === '' || val === undefined ? null : parseInt(val, 10);
          }
          return s;
        })
      }));
      let nextRound = prev.currentRound;
      if (editingRound === prev.currentRound) {
          const allFilled = newPlayers.every(p => p.scores[editingRound] !== null);
          if (allFilled && nextRound < 12) nextRound++;
      }
      return { ...prev, players: newPlayers, currentRound: nextRound };
    });
    setEditingRound(null);
    setRoundScores({});
  };

  const addPlayer = () => {
    const name = newPlayerName.trim();
    if (!name) return;
    setGameState(prev => ({
      ...prev,
      players: [...prev.players, { id: crypto.randomUUID(), name, scores: new Array(13).fill(null) }]
    }));
    setNewPlayerName('');
  };

  const ThemeToggle = () => (
    <button onClick={() => setDarkMode(!darkMode)} className="p-3 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 active:scale-95 transition-transform">
      {darkMode ? '☀️' : '🌙'}
    </button>
  );

  if (!gameState.isStarted) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center p-6 transition-colors">
        <div className="max-w-xl w-full">
          <header className="flex justify-between items-center mb-12">
            <h1 className="text-4xl font-black heading-font text-indigo-700 dark:text-indigo-400 text-center flex-1">MexiScore</h1>
            <ThemeToggle />
          </header>
          <section className="bg-white dark:bg-slate-900 rounded-[2rem] shadow-lg p-8 mb-8 border border-slate-100 dark:border-slate-800">
            <h2 className="text-xl font-bold mb-6 text-slate-800 dark:text-slate-100 uppercase tracking-widest">Participantes</h2>
            <div className="flex flex-col gap-4 mb-8">
              <input 
                type="text" 
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addPlayer()}
                placeholder="Nome do Jogador..."
                className="w-full h-14 px-5 rounded-xl border-2 border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white outline-none focus:border-indigo-500 transition-all"
              />
              <Button onClick={addPlayer} className="w-full h-14 text-lg">Adicionar Jogador</Button>
            </div>
            <div className="space-y-3 max-h-[40vh] overflow-y-auto pr-1">
              {gameState.players.map(p => (
                <div key={p.id} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800">
                  <span className="font-bold text-slate-800 dark:text-white text-lg">{p.name}</span>
                  <button onClick={() => setGameState(prev => ({...prev, players: prev.players.filter(pl => pl.id !== p.id)}))} className="text-slate-400 hover:text-rose-500 p-2 transition-colors">
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20"><path d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" /></svg>
                  </button>
                </div>
              ))}
            </div>
          </section>
          <Button size="lg" className="w-full h-20 rounded-3xl shadow-xl font-black text-xl" disabled={gameState.players.length === 0} onClick={() => setGameState(p => ({...p, isStarted: true}))}>
            Começar Jogo
          </Button>
        </div>
      </div>
    );
  }

  const sortedPlayers = [...gameState.players].sort((a, b) => (a.scores.reduce((acc, c) => acc + (c || 0), 0)) - (b.scores.reduce((acc, c) => acc + (c || 0), 0)));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col md:flex-row transition-colors">
      <aside className="w-full md:w-80 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800 p-6 flex flex-col z-10">
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-2xl font-black heading-font text-indigo-700 dark:text-indigo-400">Ranking</h2>
          <ThemeToggle />
        </div>
        <div className="space-y-4 flex-1 overflow-y-auto mb-6 pr-2">
          {sortedPlayers.map((p, idx) => (
            <div key={p.id} className="flex items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 transition-all hover:shadow-sm">
              <div className="flex items-center gap-3">
                <span className={`text-lg font-black ${idx === 0 ? 'text-amber-500' : 'text-slate-400'}`}>#{idx + 1}</span>
                <span className="font-bold text-slate-800 dark:text-white truncate max-w-[100px]">{p.name}</span>
              </div>
              <span className="font-black text-xl text-indigo-600 dark:text-indigo-400">{p.scores.reduce((acc, c) => acc + (c || 0), 0)}</span>
            </div>
          ))}
        </div>
        <div className="space-y-3 pt-6 border-t border-slate-100 dark:border-slate-800">
          <Button variant="outline" className="w-full h-12" onClick={() => setGameState(p => ({...p, isStarted: false}))}>Participantes</Button>
          <Button variant="danger" className="w-full h-12" onClick={() => setShowResetConfirm(true)}>Zerar Partida</Button>
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-8 overflow-y-auto pb-32">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white dark:bg-slate-900 rounded-[2rem] shadow-xl border border-slate-100 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[500px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950">
                    <th className="p-6 font-bold uppercase text-xs tracking-widest text-slate-400 border-b dark:border-slate-800 w-32">Rodada</th>
                    {gameState.players.map(p => (
                      <th key={p.id} className="p-6 font-bold uppercase text-xs tracking-widest text-center text-slate-400 border-b dark:border-slate-800">{p.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROUND_LABELS.map((label, roundIdx) => (
                    <tr key={label} className={`border-b border-slate-50 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-950 transition-colors ${gameState.currentRound === roundIdx ? 'bg-indigo-50/30 dark:bg-indigo-900/10' : ''}`} onClick={() => openScoreModal(roundIdx)}>
                      <td className="p-6 font-bold text-slate-700 dark:text-slate-200">Duplo {label}</td>
                      {gameState.players.map(p => (
                        <td key={p.id} className="p-6 text-center">
                          <span className={`inline-block px-4 py-2 rounded-xl font-black text-lg ${p.scores[roundIdx] === null ? 'text-slate-200 dark:text-slate-800' : 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30'}`}>
                            {p.scores[roundIdx] === null ? '-' : p.scores[roundIdx]}
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>

      <button onClick={openCamera} className="fixed bottom-8 right-8 w-20 h-20 bg-indigo-600 text-white rounded-3xl shadow-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition-all border-4 border-white dark:border-slate-800 z-50">
        <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
      </button>

      {editingRound !== null && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] max-w-lg w-full p-8 shadow-2xl border border-slate-100 dark:border-slate-800">
            <h2 className="text-2xl font-black mb-8 text-indigo-700 dark:text-indigo-400 text-center">Duplo {ROUND_LABELS[editingRound]}</h2>
            <div className="space-y-4 mb-8 max-h-[50vh] overflow-y-auto pr-2">
              {gameState.players.map(p => (
                <div key={p.id}>
                  <label className="text-xs font-bold uppercase text-slate-400 tracking-widest mb-2 block">{p.name}</label>
                  <input type="number" value={roundScores[p.id] ?? ''} onChange={(e) => setRoundScores(prev => ({...prev, [p.id]: e.target.value}))} className="w-full h-14 px-5 rounded-xl bg-slate-50 dark:bg-slate-950 border-2 border-slate-100 dark:border-slate-800 text-2xl font-black text-slate-800 dark:text-white outline-none focus:border-indigo-500 transition-colors" placeholder="0" />
                </div>
              ))}
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1 h-14" onClick={() => { setEditingRound(null); setRoundScores({}); }}>Cancelar</Button>
              <Button className="flex-1 h-14" onClick={saveRoundScores}>Salvar</Button>
            </div>
          </div>
        </div>
      )}

      {isCameraOpen && (
        <div className="fixed inset-0 bg-slate-950 z-[200] flex flex-col overflow-hidden">
          {scannerStep === 'capturing' ? (
            <div className="flex-1 relative bg-black flex flex-col">
              <header className="p-4 md:p-6 flex justify-between items-center bg-black/60 backdrop-blur-md z-10 absolute top-0 left-0 right-0">
                <div>
                  <h3 className="text-xl font-black text-white">Scanner Lote</h3>
                  <p className="text-[10px] uppercase tracking-widest text-indigo-400 font-bold">{capturedPhotos.length} fotos capturadas</p>
                </div>
                <button onClick={closeCamera} className="p-3 bg-white/10 rounded-full text-white hover:bg-white/20 transition-colors">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </header>
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-64 h-64 border-2 border-white/20 rounded-[2rem] relative">
                  <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-indigo-500 rounded-tl-xl"></div>
                  <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-indigo-500 rounded-tr-xl"></div>
                  <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-indigo-500 rounded-bl-xl"></div>
                  <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-indigo-500 rounded-br-xl"></div>
                </div>
              </div>
              <footer className="absolute bottom-0 left-0 right-0 p-8 flex justify-center items-center gap-12 bg-gradient-to-t from-black/80 to-transparent">
                 <button onClick={() => setScannerStep('preview')} className="text-white/60 font-bold text-sm underline decoration-indigo-500 underline-offset-4 active:scale-95 transition-transform">Galeria</button>
                 <button onClick={capturePhoto} className="w-20 h-20 bg-white rounded-full p-1 shadow-xl active:scale-90 transition-transform"><div className="w-full h-full border-4 border-black rounded-full flex items-center justify-center"><div className="w-12 h-12 bg-indigo-600 rounded-full"></div></div></button>
                 <button onClick={startBatchProcessing} disabled={capturedPhotos.length === 0} className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-black uppercase disabled:opacity-30 active:scale-95 transition-all shadow-lg">Analisar</button>
              </footer>
              {flashActive && <div className="absolute inset-0 bg-white z-50 animate-pulse duration-75" />}
            </div>
          ) : (
            <div className="flex-1 bg-slate-900 flex flex-col overflow-hidden">
               <header className="p-6 border-b border-white/10 flex justify-between items-center bg-slate-950">
                  <h3 className="text-xl font-black text-white">Fotos para Análise</h3>
                  <div className="flex gap-2">
                    <button onClick={() => setScannerStep('capturing')} className="text-indigo-400 font-bold bg-indigo-400/10 px-4 py-2 rounded-xl active:scale-95 transition-transform">+ Foto</button>
                    <button onClick={closeCamera} className="text-rose-400 font-bold bg-rose-400/10 px-4 py-2 rounded-xl active:scale-95 transition-transform">Fechar</button>
                  </div>
               </header>
               <div className="flex-1 overflow-y-auto p-4">
                  {isProcessingBatch ? (
                    <div className="h-full flex flex-col items-center justify-center text-white text-center">
                       <div className="w-64 h-4 bg-white/10 rounded-full overflow-hidden mb-6"><div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${batchProgress}%` }}></div></div>
                       <p className="font-black uppercase tracking-widest text-sm animate-pulse mb-8">Contando pips: {batchProgress}%</p>
                       <Button variant="outline" size="sm" onClick={() => setIsProcessingBatch(false)} className="opacity-50 hover:opacity-100">Parar Análise</Button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4">
                       {scannedResults.length > 0 ? (
                         scannedResults.map(res => (
                           <div key={res.id} className="bg-white/5 rounded-2xl overflow-hidden border border-white/10">
                              <img src={res.image} className="w-full aspect-square object-cover" alt="Peça analisada" />
                              <div className="p-3 flex flex-col"><span className="text-white font-black text-xl">{res.value} pts</span><span className="text-white/40 text-[10px] uppercase font-bold truncate">{res.notes}</span></div>
                           </div>
                         ))
                       ) : (
                         capturedPhotos.map(photo => (
                           <div key={photo.id} className="relative aspect-square rounded-2xl overflow-hidden bg-white/5 border border-white/10">
                              <img src={photo.dataUrl} className="w-full h-full object-cover opacity-60" alt="Foto capturada" />
                              <button onClick={() => setCapturedPhotos(prev => prev.filter(p => p.id !== photo.id))} className="absolute top-2 right-2 p-2 bg-rose-600/80 rounded-full text-white shadow-lg active:scale-75 transition-transform"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg></button>
                           </div>
                         ))
                       )}
                    </div>
                  )}
               </div>
               <footer className="p-6 bg-slate-950 border-t border-white/10">
                  {!isProcessingBatch && scannedResults.length === 0 && (
                    <Button className="w-full h-16 rounded-2xl text-lg shadow-xl shadow-indigo-600/20" onClick={startBatchProcessing}>Iniciar Contagem ({capturedPhotos.length})</Button>
                  )}
                  {scannedResults.length > 0 && !isProcessingBatch && (
                    <div>
                       <div className="flex justify-between items-end mb-6">
                          <span className="text-white/40 font-bold uppercase text-[10px] tracking-widest">Soma Total</span>
                          <span className="text-4xl font-black text-white">{scannedResults.reduce((acc, curr) => acc + curr.value, 0)} pts</span>
                       </div>
                       <p className="text-white/30 text-[10px] mb-4 text-center uppercase font-bold tracking-widest">Atribuir pontuação a:</p>
                       <div className="grid grid-cols-2 gap-2">
                          {gameState.players.map(p => (
                            <button key={p.id} onClick={() => applyTotalToPlayer(p.id)} className="h-12 bg-white/5 hover:bg-indigo-600 text-white rounded-xl font-bold border border-white/10 transition-all active:scale-95">{p.name}</button>
                          ))}
                       </div>
                       <Button variant="outline" className="w-full mt-4 h-12 rounded-xl text-xs opacity-50" onClick={() => {setScannedResults([]); setCapturedPhotos([]);}}>Limpar Resultados</Button>
                    </div>
                  )}
               </footer>
            </div>
          )}
        </div>
      )}

      {showResetConfirm && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-md z-[1000] flex items-center justify-center p-6">
          <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] max-w-sm w-full p-10 text-center border border-slate-100 dark:border-slate-800">
            <h3 className="text-2xl font-black mb-4 text-slate-800 dark:text-white">Zerar Tudo?</h3>
            <p className="text-slate-500 dark:text-slate-400 mb-8 font-medium">Os pontos atuais serão excluídos permanentemente.</p>
            <div className="flex flex-col gap-3">
              <Button variant="danger" className="h-14 rounded-2xl" onClick={() => { setGameState(prev => ({...prev, players: prev.players.map(pl => ({...pl, scores: new Array(13).fill(null)})), currentRound: 0})); setShowResetConfirm(false); }}>Sim, Zerar</Button>
              <Button variant="outline" className="h-14 rounded-2xl" onClick={() => setShowResetConfirm(false)}>Não, Cancelar</Button>
            </div>
          </div>
        </div>
      )}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

export default App;
