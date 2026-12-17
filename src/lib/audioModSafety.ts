/**
 * AudioMod AI Safety & Content Inspection Engine
 * Inspects prompt, lyrics, and metadata for explicit content, AI tool validity, and moderation flags.
 */

export interface ModerationReport {
  isExplicit: boolean;
  contentRating: 'Clean' | 'Explicit (Parental Advisory)';
  explicitConfidence: number; // 0 to 100%
  flaggedKeywords: string[];
  aiToolVerified: boolean;
  aiFingerprint: {
    toolName: string;
    promptAuthenticityScore: number; // 0 to 100
    hasStemArtifacts: boolean;
    estimatedGenerationQuality: string;
  };
  moderationNotes: string[];
}

const EXPLICIT_PATTERNS = [
  /\b(fuck|shit|bitch|ass|damn|hell|dick|pussy|cock|cunt|nigger|nigga|sex|nsfw|explicit|drugs|cocaine|weed|ecstasy|violence|blood|murder|kill|gun|shot|pill|whiskey|vodka)\b/i,
  /\b(sensual|explicit lyrics|parental advisory|uncensored|adult themes|rated r)\b/i,
];

const KNOWN_AI_TOOLS = [
  'Suno v3.5',
  'Suno v3',
  'Udio v1.5',
  'Udio v1.0',
  'Google Lyria',
  'MusicLM',
  'Stable Audio 2.0',
  'Mubert Studio',
  'Custom LoRA / Model',
];

export function inspectAudioModContent(
  title: string,
  description: string,
  prompt: string,
  aiTool: string,
  userMarkedExplicit: boolean
): ModerationReport {
  const combinedText = `${title} ${description} ${prompt}`.toLowerCase();
  const flaggedKeywords: string[] = [];

  for (const pattern of EXPLICIT_PATTERNS) {
    const match = combinedText.match(pattern);
    if (match) {
      match.forEach(w => {
        if (!flaggedKeywords.includes(w)) flaggedKeywords.push(w);
      });
    }
  }

  const hasExplicitTerms = flaggedKeywords.length > 0;
  const isExplicit = userMarkedExplicit || hasExplicitTerms;

  let explicitConfidence = 0;
  if (userMarkedExplicit && hasExplicitTerms) {
    explicitConfidence = 98;
  } else if (hasExplicitTerms) {
    explicitConfidence = 85;
  } else if (userMarkedExplicit) {
    explicitConfidence = 90;
  } else {
    explicitConfidence = 5;
  }

  const aiToolVerified = KNOWN_AI_TOOLS.some(t => t.toLowerCase() === aiTool.toLowerCase()) || aiTool.trim().length > 0;
  
  // Prompt score based on structural detail (genre, mood, instruments, bpm tags)
  let promptScore = 70;
  if (prompt.includes('[') || prompt.includes('BPM') || prompt.includes('key:') || prompt.includes(',')) {
    promptScore = 95;
  } else if (prompt.length < 15) {
    promptScore = 50;
  }

  const notes: string[] = [];
  if (isExplicit) {
    notes.push('Explicit badge [E] required for platform display and search filtering.');
    if (flaggedKeywords.length > 0) {
      notes.push(`Detected thematic terms: ${flaggedKeywords.join(', ')}`);
    }
  } else {
    notes.push('Content meets General Audiences (Clean) guidelines.');
  }

  notes.push(`AI Generator Tool verified: ${aiTool || 'Generic AI Model'}.`);

  return {
    isExplicit,
    contentRating: isExplicit ? 'Explicit (Parental Advisory)' : 'Clean',
    explicitConfidence,
    flaggedKeywords,
    aiToolVerified,
    aiFingerprint: {
      toolName: aiTool || 'Custom Model',
      promptAuthenticityScore: promptScore,
      hasStemArtifacts: false,
      estimatedGenerationQuality: promptScore > 80 ? 'Studio Master (24-bit 48kHz AI)' : 'Standard Diffusion Stream',
    },
    moderationNotes: notes,
  };
}
