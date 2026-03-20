import React from 'react';
import { motion } from 'motion/react';
import { Artifact } from '../types';
import { ThinkingIcon, CodeIcon, SparklesIcon } from './Icons';

interface ArtifactCardProps {
  artifact: Artifact;
  isFocused: boolean;
  onClick: () => void;
}

const ArtifactCard: React.FC<ArtifactCardProps> = ({ artifact, isFocused, onClick }) => {
  const isGenerating = artifact.status === 'streaming';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      whileHover={{ y: -5, scale: 1.02 }}
      transition={{ type: 'spring', damping: 20, stiffness: 150 }}
      onClick={onClick}
      className={`
        relative group glass-panel overflow-hidden cursor-pointer h-full flex flex-col
        ${isFocused ? 'ring-2 ring-neon-blue/50 neon-glow' : 'hover:border-white/20'}
        ${isGenerating ? 'animate-pulse border-neon-blue/30' : ''}
      `}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-white/5 bg-white/[0.02]">
        <div className="flex items-center gap-2">
          {isGenerating ? <ThinkingIcon /> : <SparklesIcon />}
          <span className="text-xs font-medium tracking-wider uppercase text-slate-400">
            {artifact.styleName || 'Initializing...'}
          </span>
        </div>
        <div className="p-1.5 rounded-full bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity">
          <CodeIcon />
        </div>
      </div>

      {/* Preview Area */}
      <div className="flex-1 relative bg-midnight/20 overflow-hidden">
        {artifact.status === 'streaming' && !artifact.content ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-slate-500">
            <ThinkingIcon />
            <p className="text-sm font-mono animate-pulse">Synthesizing {artifact.type}...</p>
          </div>
        ) : (
          <>
            {artifact.type === 'ui' && (
              <iframe
                srcDoc={artifact.content}
                title={artifact.id}
                className="w-full h-full border-none pointer-events-none"
                sandbox="allow-scripts allow-same-origin"
              />
            )}
            {artifact.type === 'image' && (
              <img 
                src={artifact.content.startsWith('data:') ? artifact.content : `data:image/png;base64,${artifact.content}`} 
                alt={artifact.styleName} 
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            )}
            {artifact.type === 'video' && (
              <video 
                src={artifact.content} 
                controls 
                className="w-full h-full object-cover"
              />
            )}
            {artifact.type === 'audio' && (
              <div className="w-full h-full flex items-center justify-center p-6">
                <audio 
                  src={artifact.content.startsWith('data:') ? artifact.content : `data:audio/mpeg;base64,${artifact.content}`} 
                  controls 
                  className="w-full"
                />
              </div>
            )}
            {artifact.type === 'analysis' && (
              <div className="w-full h-full p-6 overflow-y-auto text-sm text-slate-300 font-mono whitespace-pre-wrap">
                {artifact.content}
              </div>
            )}
          </>
        )}

        {/* Generating Overlay */}
        {isGenerating && (
          <div className="absolute inset-0 bg-midnight/60 backdrop-blur-[2px] flex flex-col justify-end p-6">
            <div className="space-y-2">
              <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: '100%' }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
                  className="h-full w-1/3 bg-gradient-to-r from-transparent via-neon-blue to-transparent"
                />
              </div>
              <p className="text-[10px] font-mono text-neon-blue uppercase tracking-widest">
                Streaming Neural Output
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="px-5 py-3 border-t border-white/5 bg-white/[0.01] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-slate-500 uppercase tracking-tighter">
            ID: {artifact.id.split('_')[1]}
          </span>
          {artifact.metadata?.thinking && (
            <span className="px-1.5 py-0.5 rounded bg-neon-purple/10 text-neon-purple text-[8px] font-bold uppercase tracking-widest border border-neon-purple/20">
              Thinking
            </span>
          )}
          {artifact.metadata?.lagPhase && (
            <span className="px-1.5 py-0.5 rounded bg-neon-blue/10 text-neon-blue text-[8px] font-bold uppercase tracking-widest border border-neon-blue/20">
              Lag Phase
            </span>
          )}
        </div>
        <div className="flex gap-1">
          <div className="w-1 h-1 rounded-full bg-neon-blue/40" />
          <div className="w-1 h-1 rounded-full bg-neon-purple/40" />
        </div>
      </div>
    </motion.div>
  );
};

export default ArtifactCard;
