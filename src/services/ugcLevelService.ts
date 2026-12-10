import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, isFirebaseReady } from './firebase';

// 0: Empty, 1: Neon Wall, 2: Energy Orb, 3: Laser Hazard, 4: Goal Portal, 5: Jump Pad, 6: Start Pad
export type UgcTileType = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type UgcArenaTheme = 'cyber-grid' | 'solar-citadel' | 'void-obsidian';

export interface UgcCustomLevel {
  id: string;
  title: string;
  author: string;
  authorUid?: string;
  gameId: string;
  theme?: UgcArenaTheme;
  gridSize: number;
  tiles: UgcTileType[];
  heights?: number[];
  isPublic?: boolean;
  verifiedClear?: boolean;
  likesCount?: number;
  playsCount?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface ArenaValidationResult {
  valid: boolean;
  hasStart: boolean;
  hasGoal: boolean;
  reachableGoal: boolean;
  orbCount: number;
  message: string;
}

const STORAGE_KEY_LEVELS = 'zigame_ugc_custom_levels_v1';
const STORAGE_KEY_LIKED = 'zigame_ugc_liked_ids_v1';

const DEFAULT_COMMUNITY_LEVELS: UgcCustomLevel[] = [
  {
    id: 'lvl_cyber_labyrinth',
    title: 'Cyber Labyrinth Alpha',
    author: 'ZiArchitect',
    gameId: 'maze-runner',
    theme: 'cyber-grid',
    gridSize: 8,
    tiles: [
      6, 1, 0, 2, 0, 1, 0, 4,
      0, 1, 0, 1, 0, 1, 0, 1,
      0, 0, 2, 1, 5, 0, 2, 0,
      1, 1, 0, 1, 1, 1, 0, 0,
      0, 2, 0, 0, 3, 0, 0, 1,
      0, 1, 1, 0, 1, 1, 0, 0,
      0, 0, 2, 0, 5, 1, 2, 0,
      0, 1, 0, 0, 0, 0, 0, 0,
    ],
    heights: Array(64).fill(1).map((_, i) => (i % 9 === 0 ? 2 : 1)),
    isPublic: true,
    verifiedClear: true,
    likesCount: 48,
    playsCount: 192,
    createdAt: 1790000000000,
  },
  {
    id: 'lvl_neon_fortress',
    title: 'Solar Voxel Citadel',
    author: 'VoxelMaster',
    gameId: 'world-box',
    theme: 'solar-citadel',
    gridSize: 8,
    tiles: [
      6, 0, 0, 2, 0, 0, 1, 1,
      1, 2, 0, 1, 1, 0, 2, 1,
      0, 0, 5, 2, 2, 0, 0, 0,
      0, 1, 2, 4, 0, 2, 1, 0,
      0, 1, 2, 0, 0, 2, 1, 0,
      0, 0, 0, 2, 2, 5, 0, 0,
      1, 3, 0, 1, 1, 0, 3, 1,
      1, 1, 0, 0, 0, 0, 1, 1,
    ],
    heights: Array(64).fill(1).map((_, i) => (i >= 18 && i <= 45 ? 2 : 1)),
    isPublic: true,
    verifiedClear: true,
    likesCount: 36,
    playsCount: 144,
    createdAt: 1790000500000,
  },
  {
    id: 'lvl_void_gauntlet',
    title: 'Void Jump Gauntlet',
    author: 'NeonForger',
    gameId: 'maze-runner',
    theme: 'void-obsidian',
    gridSize: 8,
    tiles: [
      6, 0, 2, 1, 3, 0, 2, 4,
      1, 1, 0, 1, 0, 1, 1, 0,
      0, 5, 0, 0, 2, 0, 0, 0,
      0, 1, 1, 3, 1, 1, 2, 1,
      2, 0, 0, 0, 5, 0, 0, 0,
      1, 1, 2, 1, 1, 3, 1, 0,
      0, 0, 0, 2, 0, 0, 2, 0,
      0, 3, 1, 1, 0, 1, 0, 0,
    ],
    heights: Array(64).fill(1).map((_, i) => (i % 7 === 0 ? 3 : 1)),
    isPublic: true,
    verifiedClear: true,
    likesCount: 64,
    playsCount: 238,
    createdAt: 1790000900000,
  },
];

export class UgcLevelService {
  public validateArena3D(level: Pick<UgcCustomLevel, 'gridSize' | 'tiles'>): ArenaValidationResult {
    const size = level.gridSize || 8;
    const total = size * size;
    const tiles = level.tiles || [];

    const startIdx = tiles.findIndex((t) => t === 6);
    const goalIndices: number[] = [];
    let orbCount = 0;
    for (let i = 0; i < Math.min(total, tiles.length); i++) {
      if (tiles[i] === 4) goalIndices.push(i);
      if (tiles[i] === 2) orbCount++;
    }

    const hasStart = startIdx >= 0;
    const hasGoal = goalIndices.length > 0;
    if (!hasGoal) {
      return {
        valid: false,
        hasStart,
        hasGoal: false,
        reachableGoal: false,
        orbCount,
        message: 'Tambahkan minimal 1 Goal Portal agar arena dapat diselesaikan.',
      };
    }

    const origin = hasStart ? startIdx : 0;
    if (tiles[origin] === 1 || tiles[origin] === 3) {
      return {
        valid: false,
        hasStart,
        hasGoal,
        reachableGoal: false,
        orbCount,
        message: 'Titik mulai tertutup dinding atau laser hazard.',
      };
    }

    // BFS reachability check (Jump Pads allow 2-tile leap!)
    const visited = new Set<number>([origin]);
    const queue: number[] = [origin];
    let reachableGoal = false;

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (tiles[curr] === 4) {
        reachableGoal = true;
        break;
      }
      const r = Math.floor(curr / size);
      const c = curr % size;
      const maxStep = tiles[curr] === 5 ? 2 : 1;
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];

      for (const [dr, dc] of dirs) {
        for (let step = 1; step <= maxStep; step++) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
          const nIdx = nr * size + nc;
          if (visited.has(nIdx)) continue;
          const tile = tiles[nIdx];
          if (tile === 1 || tile === 3) continue;
          visited.add(nIdx);
          queue.push(nIdx);
        }
      }
    }

    return {
      valid: reachableGoal,
      hasStart,
      hasGoal,
      reachableGoal,
      orbCount,
      message: reachableGoal
        ? `Arena valid! Jalur ke Goal Portal terbuka (${orbCount} Energy Orb).`
        : 'Goal Portal terhalang dinding/hazard. Buka jalur atau tambahkan Jump Pad.',
    };
  }

  public encodeLevelCode(
    level: Pick<UgcCustomLevel, 'title' | 'author' | 'gameId' | 'gridSize' | 'tiles' | 'heights' | 'theme'>
  ): string {
    const payload = {
      t: (level.title || 'Custom Arena').slice(0, 48),
      a: (level.author || 'Player').slice(0, 24),
      g: (level.gameId || 'maze-runner').slice(0, 32),
      th: level.theme || 'cyber-grid',
      s: level.gridSize || 8,
      d: level.tiles.join(''),
      h: (level.heights || level.tiles.map(() => 1)).join(''),
    };
    const json = JSON.stringify(payload);
    const b64 =
      typeof btoa === 'function'
        ? btoa(encodeURIComponent(json))
        : Buffer.from(encodeURIComponent(json), 'utf8').toString('base64');
    return `ZGLVL-${b64}`;
  }

  public decodeLevelCode(code: string): UgcCustomLevel | null {
    const clean = (code || '').trim();
    if (!clean.startsWith('ZGLVL-')) return null;
    try {
      const b64 = clean.slice(6);
      const decodedUri =
        typeof atob === 'function'
          ? atob(b64)
          : Buffer.from(b64, 'base64').toString('utf8');
      const parsed = JSON.parse(decodeURIComponent(decodedUri));
      const gridSize = Number(parsed.s) || 8;
      if (gridSize < 4 || gridSize > 12 || typeof parsed.d !== 'string') return null;

      const total = gridSize * gridSize;
      const tiles: UgcTileType[] = parsed.d
        .slice(0, total)
        .split('')
        .map((c: string) => {
          const n = Number(c);
          return (n >= 0 && n <= 6 ? n : 0) as UgcTileType;
        });

      while (tiles.length < total) tiles.push(0);

      const heights: number[] =
        typeof parsed.h === 'string'
          ? parsed.h
              .slice(0, total)
              .split('')
              .map((c: string) => {
                const n = Number(c);
                return n >= 1 && n <= 3 ? n : 1;
              })
          : Array(total).fill(1);
      while (heights.length < total) heights.push(1);

      const theme: UgcArenaTheme =
        parsed.th === 'solar-citadel' || parsed.th === 'void-obsidian'
          ? parsed.th
          : 'cyber-grid';

      return {
        id: `ugc_${Date.now()}`,
        title: String(parsed.t || 'Imported Arena').slice(0, 48),
        author: String(parsed.a || 'Community').slice(0, 24),
        gameId: String(parsed.g || 'maze-runner').slice(0, 32),
        theme,
        gridSize,
        tiles,
        heights,
        isPublic: true,
        verifiedClear: false,
        likesCount: 0,
        playsCount: 0,
        createdAt: Date.now(),
      };
    } catch {
      return null;
    }
  }

  public getSavedLevels(): UgcCustomLevel[] {
    if (typeof localStorage === 'undefined') return DEFAULT_COMMUNITY_LEVELS;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_LEVELS);
      if (!raw) return DEFAULT_COMMUNITY_LEVELS;
      const saved = JSON.parse(raw) as UgcCustomLevel[];
      return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_COMMUNITY_LEVELS;
    } catch {
      return DEFAULT_COMMUNITY_LEVELS;
    }
  }

  public saveLevel(level: UgcCustomLevel): UgcCustomLevel[] {
    const existing = this.getSavedLevels().filter((l) => l.id !== level.id);
    const updated = [level, ...existing].slice(0, 32);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY_LEVELS, JSON.stringify(updated));
      } catch {}
    }
    return updated;
  }

  public async fetchCommunityArenas(): Promise<UgcCustomLevel[]> {
    const localLevels = this.getSavedLevels();
    if (!isFirebaseReady() || !db) {
      return localLevels;
    }
    try {
      const q = query(collection(db, 'ugcArenas'), where('isPublic', '==', true), limit(24));
      const snap = await getDocs(q);
      const remote: UgcCustomLevel[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.title === 'string' && Array.isArray(d.tiles)) {
          remote.push({
            id: docSnap.id,
            title: d.title,
            author: d.authorName || 'Creator',
            authorUid: d.authorUid,
            gameId: 'maze-runner',
            theme: d.theme || 'cyber-grid',
            gridSize: Number(d.gridSize) || 8,
            tiles: d.tiles as UgcTileType[],
            heights: Array.isArray(d.heights) ? d.heights : undefined,
            isPublic: Boolean(d.isPublic),
            verifiedClear: Boolean(d.verifiedClear),
            likesCount: Number(d.likesCount) || 0,
            playsCount: Number(d.playsCount) || 0,
            createdAt: Number(d.createdAt) || Date.now(),
            updatedAt: Number(d.updatedAt) || Date.now(),
          });
        }
      });

      const mergedMap = new Map<string, UgcCustomLevel>();
      [...remote, ...localLevels].forEach((lvl) => {
        if (!mergedMap.has(lvl.id)) mergedMap.set(lvl.id, lvl);
      });
      return Array.from(mergedMap.values()).sort((a, b) => (b.likesCount || 0) - (a.likesCount || 0));
    } catch {
      return localLevels;
    }
  }

  public async publishArena(
    level: UgcCustomLevel
  ): Promise<{ saved: UgcCustomLevel; syncedToCloud: boolean }> {
    const now = Date.now();
    const cleanId = level.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `arena_${now}`;
    const prepared: UgcCustomLevel = {
      ...level,
      id: cleanId,
      title: (level.title || 'Arena 3D Baru').trim().slice(0, 48),
      author: (level.author || 'Commander').trim().slice(0, 24),
      theme: level.theme || 'cyber-grid',
      heights: level.heights || level.tiles.map(() => 1),
      isPublic: level.isPublic !== false,
      likesCount: level.likesCount || 0,
      playsCount: level.playsCount || 0,
      createdAt: level.createdAt || now,
      updatedAt: now,
    };

    this.saveLevel(prepared);

    const user = auth?.currentUser;
    if (isFirebaseReady() && db && user && user.uid && user.emailVerified) {
      try {
        await setDoc(doc(db, 'ugcArenas', cleanId), {
          id: cleanId,
          title: prepared.title,
          authorUid: user.uid,
          authorName: prepared.author,
          theme: prepared.theme,
          gridSize: prepared.gridSize,
          tiles: prepared.tiles,
          heights: prepared.heights,
          isPublic: prepared.isPublic,
          verifiedClear: Boolean(prepared.verifiedClear),
          likesCount: 0,
          playsCount: 0,
          createdAt: prepared.createdAt,
          updatedAt: now,
        });
        return { saved: { ...prepared, authorUid: user.uid }, syncedToCloud: true };
      } catch {
        return { saved: prepared, syncedToCloud: false };
      }
    }

    return { saved: prepared, syncedToCloud: false };
  }

  public hasLikedArena(arenaId: string): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_LIKED);
      const list = raw ? (JSON.parse(raw) as string[]) : [];
      return list.includes(arenaId);
    } catch {
      return false;
    }
  }

  public async likeArena(arena: UgcCustomLevel): Promise<number> {
    if (this.hasLikedArena(arena.id)) return arena.likesCount || 0;
    const nextLikes = (arena.likesCount || 0) + 1;

    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_KEY_LIKED);
        const list = raw ? (JSON.parse(raw) as string[]) : [];
        localStorage.setItem(STORAGE_KEY_LIKED, JSON.stringify([...list, arena.id]));
      } catch {}
    }

    this.saveLevel({ ...arena, likesCount: nextLikes });

    if (isFirebaseReady() && db && auth?.currentUser && arena.authorUid) {
      try {
        await updateDoc(doc(db, 'ugcArenas', arena.id), {
          likesCount: nextLikes,
          updatedAt: Date.now(),
        });
      } catch {}
    }

    return nextLikes;
  }
}

export const ugcLevelService = new UgcLevelService();
