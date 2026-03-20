/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

export interface Artifact {
  id: string;
  type: 'ui' | 'image' | 'video' | 'audio' | 'analysis';
  styleName: string;
  content: string; // HTML for UI, Base64 for Image/Audio, URL for Video, Markdown for Analysis
  status: 'streaming' | 'complete' | 'error';
  metadata?: {
    size?: '1K' | '2K' | '4K';
    aspectRatio?: '16:9' | '9:16';
    duration?: number;
    voice?: string;
    thinking?: string;
    lagPhase?: boolean;
  };
}

export interface Session {
    id: string;
    prompt: string;
    timestamp: number;
    artifacts: Artifact[];
}

export interface ComponentVariation { name: string; content: string; }
export interface LayoutOption { name: string; css: string; previewHtml: string; }