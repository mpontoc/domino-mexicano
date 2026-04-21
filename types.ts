
export interface Player {
  id: string;
  name: string;
  scores: (number | null)[]; // One for each round (12 down to 0)
}

export interface GameState {
  players: Player[];
  currentRound: number; // 0 to 12
  isStarted: boolean;
  cachedRules?: string;
}

export const ROUND_LABELS = [
  "12", "11", "10", "9", "8", "7", "6", "5", "4", "3", "2", "1", "0"
];
