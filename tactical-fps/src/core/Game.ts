import * as THREE from 'three';
import { BotSquad, type SquadMember } from '../ai/BotSquad';
import { preloadAgentModels } from '../ai/AgentModel';
import { CHARACTER_NEAR_RANGE, CHARACTER_VIEW } from '../ai/CharacterMotion';
import type { Bot, Combatant } from '../ai/Bot';
import { NavGrid } from '../ai/NavGrid';
import { TacticalDirector } from '../ai/TacticalDirector';
import { TacticalMap } from '../ai/TacticalMap';
import { HitscanSystem, type HitscanResult } from '../combat/HitscanSystem';
import { GrenadeSystem, type FlashObserver, type GrenadeKind } from '../combat/Grenades';
import { GrenadeEffects } from '../fx/GrenadeEffects';
import { BombEffects } from '../fx/BombEffects';
import { BombObjective, type BombActor } from '../game/BombObjective';
import { TrainingRange } from '../combat/TrainingRange';
import { BOMB_CONFIG, CAMERA_CONFIG, GRENADE_CONFIG, LEAN_CONFIG, PLAYER_CONFIG, QUALITY_PRESETS, SIM_CONFIG, type QualityLevel } from '../config';
import { AudioEngine } from '../audio/AudioEngine';
import { WeaponAudio } from '../audio/WeaponAudio';
import { BloodEffects } from '../fx/BloodEffects';
import { CombatEffects } from '../fx/CombatEffects';
import { ShellCasings } from '../fx/ShellCasings';
import { ImpactEffects } from '../fx/ImpactEffects';
import { createInputState } from '../input/InputState';
import { keyLabel, loadControls, saveControls } from '../input/Controls';
import { loadHandedness, saveHandedness, type Handedness } from './Handedness';
import { GameInput } from '../input/GameInput';
import { loadTouchSettings, saveTouchSettings, type TouchSettings } from '../input/TouchSettings';
import { loadTouchLayout, saveTouchLayout, type TouchLayout } from '../input/TouchLayout';
import { TouchLayoutEditor } from '../ui/TouchLayoutEditor';
import { classify, loadInputMode, readSignals, resolveTouch, saveInputMode, touchFromInput, urlTouchOverride, type DeviceInfo, type InputModeSetting } from '../input/DeviceMode';
import { FirstPersonBody, type BodyState } from '../player/FirstPersonBody';
import { PlayerController } from '../player/PlayerController';
import { PlayerCombat, RESPAWN_DELAY, type PlayerDamageEvent } from '../player/PlayerCombat';
import { Match, BOT_COUNT_OPTIONS, KILL_TARGET_OPTIONS, TIME_LIMIT_OPTIONS, type GameMode } from '../game/Match';
import { loadMatchSettings, parseMode, parseObjective, saveMatchSettings, type MatchSettings } from '../game/MatchSettings';
import type { Puppet } from '../net/Puppets';
import { DEFAULT_TEAM_MATCH, otherTeam, ROUND_TIME_OPTIONS, ROUNDS_TO_WIN_OPTIONS, TeamMatch, TEAMS, type Team } from '../game/TeamMatch';
import { Hud } from '../ui/Hud';
import { MatchHud } from '../ui/MatchHud';
import { TeamHud, type BombHudState } from '../ui/TeamHud';
import { BuyMenu } from '../ui/BuyMenu';
import { BuyLoadout, LOADOUT_RULES, type BuyResult } from '../game/Economy';
import { CATALOG } from '../weapons/catalog';
import { loadGltfScene } from '../weapons/view/GltfWeaponView';
import { createWeaponView, loadWeaponView, preloadWeaponViews } from '../weapons/view/WeaponView';
import type { MenuWeapon } from '../ui/MainMenu';
import { renderWeaponThumbnails } from '../ui/weaponThumbnails';
import type { WeaponCategory, WeaponDefinition, WeaponViewSpec } from '../weapons/WeaponDefinition';
import { ViewModelLayer } from '../weapons/view/ViewModelLayer';
import type { Weapon } from '../weapons/Weapon';
import { AR_01, DEFAULT_LOADOUT, SR_01, WEAPONS } from '../weapons/weapons';
import { WeaponSystem, type WeaponCommand } from '../weapons/WeaponSystem';
import type { WeaponAnimState } from '../weapons/view/WeaponView';
import { findMap, MAPS, type MapDefinition } from '../maps';
import { disposeMap, loadMap, type LoadedMap, type SpawnPoint } from '../world/MapLoader';
import { Pigeons, preloadPigeons } from '../world/Pigeons';
import { createSkyEnvironment, HORIZON_COLOR, SkyDome } from '../world/Sky';
import { enhanceMapMaterials, setSkyOcclusion, setSurfaceGround } from '../world/SurfaceMaterials';
import { bakeSkyOcclusion, skyVisibilityAt, type SkyOcclusionGrid } from '../world/SkyOcclusion';
import { FRAME_LIMIT_OPTIONS, FrameLoop, type FrameLimit } from './FrameLoop';
import { AutoQualityMonitor, saveAutoState, type AutoState } from './AutoQuality';
import { SwitchableEconomyBackend } from '../economy/AccountClient';
import { ACCOUNTS_ENABLED, AccountSession } from '../economy/AccountSession';
import { LocalEconomyBackend } from '../economy/EconomyBackend';
import { AccountPanel } from '../ui/AccountPanel';
import { MultiplayerPanel } from '../ui/MultiplayerPanel';
import { Lobby } from '../ui/Lobby';
import { LobbyBackdrop } from './LobbyBackdrop';
import { KillConfirm } from '../game/KillConfirm';
import { TrainingStats, type CombatStats } from '../game/CombatStats';
import { Minimap, type MinimapDot } from '../ui/Minimap';
import { buildMinimapLayout } from '../world/MinimapLayout';
import { CameraMotion, SHOT_SHAKE } from '../player/CameraMotion';
import { FrameStats, isSoftwareRenderer, webglRenderer } from './FrameStats';
import { AllyMarkers } from '../fx/AllyMarkers';
import { HitFeedback } from '../game/HitFeedback';
import { LoadoutService } from '../economy/LoadoutService';
import { findSkin, PLAYER_TARGET } from '../economy/SkinCatalog';
import type { AccountState, MatchResult, SkinDef } from '../economy/types';
import { armsAppearance, bodyAppearance, SkinRenderer } from '../skins/SkinRenderer';
import { ownClaims, shownAsset } from '../skins/SkinClaims';
import { errorMessage, GridStore } from '../ui/GridStore';
import { FirstPersonArms } from '../weapons/view/FirstPersonArms';
import { killBy, type KillEvent, type ScoreLine } from '../game/Match';
import { Weapon as WeaponState } from '../weapons/Weapon';
import { ROOM_CAPACITY, type Platform, type RoomInfo } from '../net/Protocol';
import type { NetSession } from '../net/NetSession';
import { NetHost, type HostGame } from '../net/NetHost';
import { NetClient, type ClientGame } from '../net/NetClient';
import { teamWaitOf, type TeamWaitMsg, type ToClient } from '../net/GameMessages';
import { applyBomb, applyMatch, applyTeamMatch, type BombStateMsg, type MatchState, type TeamMatchState } from '../net/Mirror';

/** When the case leaves after a round (s): at once, or when the pump (shotgun) / bolt (sniper) is worked. */
// SR-01 (the sniper) is semi-automatic (Phase 30's performance): its case leaves with the shot.
const EJECT_DELAY: Record<Exclude<WeaponCategory, 'melee'>, number> = { rifle: 0, smg: 0, pistol: 0, shotgun: 0.22, sniper: 0, dmr: 0, lmg: 0 };
/** Case throw (m/s): out of the port's side, up, back toward the shooter. */
const EJECT: Record<Exclude<WeaponCategory, 'melee'>, { side: number; up: number; back: number }> = {
  rifle: { side: 1.8, up: 1.5, back: 0.3 },
  smg: { side: 1.6, up: 1.3, back: 0.25 },
  pistol: { side: 1.1, up: 2.0, back: 0.3 },
  shotgun: { side: 1.5, up: 1.1, back: 0.2 },
  sniper: { side: 1.2, up: 1.1, back: 0.3 },
  dmr: { side: 2.0, up: 1.4, back: 0.3 },
  // Belt-fed: cases (and links) drop out under the receiver.
  lmg: { side: 0.35, up: -1.4, back: 0.15 },
};
/** Peak of the world muzzle light per weapon (high quality). */
const MUZZLE_LIGHT: Record<Exclude<WeaponCategory, 'melee'>, number> = { rifle: 6, smg: 4.5, pistol: 3.5, shotgun: 9, sniper: 9, dmr: 7.5, lmg: 6.5 };
const DOWN = new THREE.Vector3(0, -1, 0);
/** Ally chevron colour per team (the team colours of the HUD, a touch lighter to read on dark walls). */
const TEAM_MARKER_COLOR: Record<'blue' | 'red', number> = { blue: 0x6aa2ff, red: 0xff7a6a };
const team = (t: string): 'blue' | 'red' => (t === 'red' ? 'red' : 'blue');
/** Rays that judge whether the player stands indoors (for the reverb): up, and four ways around. */
const SPACE_RAYS = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
const _spaceFrom = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _leanShift = new THREE.Vector3();
const _UP = new THREE.Vector3(0, 1, 0);
const _motionEvents = { steps: 0, landing: 0 };
const UP = new THREE.Vector3(0, 1, 0);
/** World muzzle flash size of someone else's shot, per kind of weapon (CombatEffects.flash). */
const WORLD_FLASH: Record<Exclude<WeaponCategory, 'melee'>, number> = { rifle: 1, smg: 0.75, pistol: 0.65, shotgun: 1.5, sniper: 1.6, dmr: 1.3, lmg: 1.1 };
const _casePort = new THREE.Vector3();
const _caseVel = new THREE.Vector3();
const _caseRight = new THREE.Vector3();
const _caseUp = new THREE.Vector3();
const _caseBack = new THREE.Vector3();

/**
 * Switching weapons: how long the one in hand takes to go down before the new one is drawn (s). Part
 * of the new weapon's draw time, never added to it: at most 0.15 s, under a third of the draw.
 */
function holsterTime(def: WeaponDefinition): number {
  return Math.min(0.15, def.equipTime * 0.3);
}

/** How long a room member collects the host's hit reports of one round before showing them (ms). */
const NET_HIT_GATHER_MS = 15;

const QUALITY_OPTIONS: readonly { value: QualityLevel | 'auto'; label: string }[] = [
  { value: 'auto', label: '자동 (권장)' },
  { value: 'low', label: '낮음 (성능 우선)' },
  { value: 'medium', label: '중간' },
  { value: 'high', label: '높음' },
];
const VOLUME_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0, label: '끄기' },
  { value: 0.25, label: '25%' },
  { value: 0.5, label: '50%' },
  { value: 0.75, label: '75%' },
  { value: 1, label: '100%' },
];
import { loadRenderScale, RENDER_SCALE_OPTIONS, saveRenderScale, saveSettings, type Settings } from './Settings';
import { KNIFE_MODEL_VIEWS, knifeViewSpec, skinnedWeaponName } from '../weapons/knifeModels';
import { thirdPersonViews } from '../weapons/view/ThirdPersonWeapons';
import { AIM_ASSIST, assistLook, recoilScaleFor, wrapAngle, type AimCandidate } from '../input/AimAssist';
import { GyroAim, type GyroStatus } from '../input/GyroAim';
import { describePlatformStats, loadPlatformStats, recordPlatformMatch } from '../game/PlatformStats';

const _muzzleWorld = new THREE.Vector3();
const _specEye = new THREE.Vector3();
const _specDir = new THREE.Vector3();
const _throwEye = new THREE.Vector3();
const _throwDir = new THREE.Vector3();
const GRENADE_NAMES: Record<GrenadeKind, string> = { flash: 'FLASH-01', smoke: 'SMOKE-01' };

/** Team match roster: the player leads BLUE with 4 bots; RED is 5 bots. */
const TEAM_ROSTER: readonly SquadMember[] = [
  ...['Alpha', 'Bravo', 'Charlie', 'Delta'].map((name) => ({ name, team: 'blue' })),
  ...['Echo', 'Foxtrot', 'Golf', 'Hotel', 'India'].map((name) => ({ name, team: 'red' })),
];
/** 1대1: one opponent seat (a room member plays it; its AI never fights). */
const DUEL_ROSTER: readonly SquadMember[] = [{ name: '상대', team: 'red' }];
/** 1대1 rules: rounds to elimination, short prep (no buying), the deathmatch loadout. */
const DUEL_RULES = { roundsToWin: 5, roundTime: 90, prepTime: 4 } as const;
/** 1대1: seconds the match waits for a dropped opponent to rejoin before it ends in the other's favour. */
export const DUEL_REJOIN_SECONDS = 30;

/** Minimap: frames per second it is drawn, how often (s) the player's sight of enemies is checked, how long (s) a seen enemy stays where it was last seen. */
const MINIMAP_FPS = 15;
const MINIMAP_SIGHT_EVERY = 0.1;
const MINIMAP_MEMORY = 1.5;
/** Farthest an enemy is made out for the minimap (m): the bots' sight range. */
const MINIMAP_SIGHT_RANGE = 70;
/** Mobile aim assist: enemy aim points checked per frame at most (each a ray against the map). */
const ASSIST_MAX_POINTS = 24;
/** Enemy aim points as fractions of the body height: chest and head. */
const ASSIST_HEIGHTS = [0.72, 0.92] as const;
const _assistOut = { yaw: 0, pitch: 0 };
const _assistIn = { yaw: 0, pitch: 0 };
const _frustum = new THREE.Frustum();
const _vp = new THREE.Matrix4();
const _chest = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

/** Seconds after dying before the team match camera switches to a living teammate. */
const SPECTATE_AFTER = 1.5;

export class Game implements HostGame, ClientGame {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  /** The lobby's background picture (own camera; see LobbyBackdrop). */
  readonly lobbyBackdrop = new LobbyBackdrop(this.scene);
  readonly camera: THREE.PerspectiveCamera;
  readonly hud: Hud;
  /** Graphics level in use (automatic quality may lower it during play). */
  get quality(): QualityLevel {
    return this.qualityLevel;
  }
  private qualityLevel: QualityLevel;
  /** Render resolution scale (settings: 해상도 배율), read before the renderer is made. */
  private renderScale = loadRenderScale();
  /** Automatic quality measuring this session (null: the level was chosen by hand or in the link). */
  readonly autoQuality: AutoQualityMonitor | null;
  mapDef: MapDefinition;
  readonly settings: Settings;

  map: LoadedMap | null = null;
  player: PlayerController | null = null;
  hitscan: HitscanSystem | null = null;
  weapons: WeaponSystem | null = null;
  /** Training dummies of the current map. */
  trainingRange: TrainingRange | null = null;
  /** Tactical minimap (all modes; enemies only as seen by the player: see updateMinimap). */
  readonly minimap: Minimap;
  private minimapMapId: string | null = null;
  private minimapClock = 0;
  private minimapSightClock = 0;
  /** Enemies the player has seen: where and when (s, fxClock) it last saw each. */
  private readonly enemySeen = new Map<string, { x: number; z: number; at: number }>();
  private readonly allyDots: MinimapDot[] = Array.from({ length: 16 }, () => ({ x: 0, z: 0, alpha: 1 }));
  private readonly enemyDots: MinimapDot[] = Array.from({ length: 16 }, () => ({ x: 0, z: 0, alpha: 1 }));

  /** Training's own combat record (the dummies), apart from any match's; started again with each training session. */
  readonly trainingStats = new TrainingStats();
  /** The local player's health, death and respawn timer (bullets reach it through the hitscan). */
  combat: PlayerCombat | null = null;
  /** Spawn point used by the last (re)spawn. */
  spawnPoint: SpawnPoint | null = null;
  /** Last training-target hit, shown in the F3 overlay. */
  private lastHit = '';
  /** 'deathmatch' (bots, match rules), 'team' (5v5 rounds) or 'training' (dummies). `?mode=` overrides the saved choice. */
  mode: GameMode;
  readonly matchSettings: MatchSettings;
  /** Walkable grid of the current map (built when bots need it). */
  nav: NavGrid | null = null;
  squad: BotSquad | null = null;
  match: Match | null = null;
  /** 5v5 round match (team mode only). */
  teamMatch: TeamMatch | null = null;
  /** Team match spawn spots per team (index 0 of BLUE is the player's), built once per map. */
  teamSpawns: Record<Team, SpawnPoint[]> | null = null;
  private readonly matchHud: MatchHud;
  private readonly teamHud: TeamHud;
  /** Team match buy menu ("작전 준비") and the player's gear for the current round. */
  private readonly buyMenu: BuyMenu;
  readonly buyLoadout = new BuyLoadout();
  /**
   * The buy menu is open: the pointer lock is released for the mouse, yet
   * the simulation keeps running (the buy clock counts down; everyone is
   * frozen in the prep phase anyway) and no game input gets through.
   */
  buyMenuOpen = false;
  /** Team match: number key (0 = "1") of each entry of the player's loadout; null outside the team match. */
  private playerSlotKeys: number[] | null = null;
  /** 조작 방식: auto (detected) / PC / 모바일, kept on this browser. */
  inputModeSetting: InputModeSetting = 'auto';
  /** What the device looks like (pointers, touch, screen). */
  deviceInfo: DeviceInfo = { kind: 'desktop', touch: false, reason: '' };
  /** Touch controls layout and feel (applied to the touch controls whenever they exist). */
  touchSettings!: TouchSettings;
  /** The player's own placement of the touch controls (버튼 배치 편집), null = default arrangement. */
  touchLayout: TouchLayout | null = null;
  layoutEditor!: TouchLayoutEditor;

  /** Looking through a weapon scope this frame (derived every frame from button, weapon and state). */
  scoped = false;
  /** Thrown utility on the current map (FLASH-01 / SMOKE-01 of the team match). */
  grenades: GrenadeSystem | null = null;
  readonly grenadeFx = new GrenadeEffects();
  /** Bomb objective bot tactics: the map's sites analysed once per map, and the plan of the current match. */
  tacticalMap: TacticalMap | null = null;
  director: TacticalDirector | null = null;
  /** Seconds since the current round went live (director). */
  private liveTime = 0;
  /** `?seed=N`: bots' random choices from a fixed seed (reproducible runs); null = Math.random. */
  private readonly seed: number | null;
  /** This browser's offline GRID record (not server-verified). */
  private readonly localEconomy = new LocalEconomyBackend();
  /** GRID credits, skins and missions: the offline record, or the signed-in server account. */
  readonly economy = new SwitchableEconomyBackend(this.localEconomy);
  /** Account server on this origin (if any) and the sign-in state. */
  readonly accountSession = new AccountSession(this.economy, this.localEconomy);
  /** The account as the economy last reported it (null until loaded). */
  account: AccountState | null = null;
  /** Puts equipped skins on the player's weapons, hands and body (cosmetic only). */
  readonly skins = new SkinRenderer();
  private gridStore!: GridStore;
  /** The match being played (its economy result id), and whether its result was handed in. */
  matchRecord: { id: string; mode: GameMode; settled: boolean } | null = null;
  private matchSerial = 0;
  /** Multiplayer: the relay connection, and this game's role in its room (host runs the match; client plays one character). */
  net: NetSession | null = null;
  netHost: NetHost | null = null;
  netClient: NetClient | null = null;
  /** The player's team in a team match (BLUE in single player and for the room host). */
  localTeam: Team = 'blue';
  /** Effects of other players' weapons (sound needs a weapon state per definition). */
  private readonly netWeapons = new Map<string, WeaponState>();
  /** Ambient pigeons of the current map (null while loading or without the model). */
  pigeons: Pigeons | null = null;
  /** C4 objective of the team match (objective 'bomb' on a map with bomb sites). */
  bomb: BombObjective | null = null;
  readonly bombFx = new BombEffects();
  /** Grenade in the player's hand instead of the weapon (null = the weapon). */
  heldGrenade: GrenadeKind | null = null;
  /** Seconds left drawing the grenade; the trigger's state on the last tick (a throw needs a fresh press). */
  private grenadeDraw = 0;
  private grenadeTriggerHeld = true;
  /** The player's flash blindness left (s). */
  flashBlind = 0;
  /** First-person grenade (temporary procedural model), drawn in place of the weapon. */
  private readonly handScene = new THREE.Scene();
  private readonly handGrenade: THREE.Mesh;
  /** Team match: which living teammate a dead player watches, and the fire button's last state (to cycle). */
  private spectateIndex = 0;
  private spectateFireHeld = false;
  private scoreboardHeld = false;
  /** The player as bots see it. */
  private readonly playerCombatant: Combatant;
  readonly impacts = new ImpactEffects();
  /** Blood mist, droplets and wall spatter on body hits. */
  readonly blood = new BloodEffects();
  /** Tracers and world muzzle flashes (cosmetic). */
  readonly fx = new CombatEffects();
  /** Spent cases from the ejection ports (cosmetic, local only: never sent, never part of ammo or hits). */
  readonly casings = new ShellCasings((from) => {
    const d = this.map?.collision.raycast(from, DOWN, 4);
    return d === null || d === undefined ? null : from.y - d;
  });
  /** Chevrons over teammates (team match; depth tested, allies only). */
  readonly allyMarkers = new AllyMarkers();
  private readonly allyFeet: THREE.Vector3[] = [];
  /** The eye's own motion (steps, landings, breathing): camera position and roll only, never the aim. */
  readonly cameraMotion = new CameraMotion();
  private spaceTimer = 0;
  /** Time the last map took to download and build (ms; diagnostics). */
  mapLoadMs = 0;
  /** Baked sky visibility of the loaded map (null at low quality). */
  skyGrid: SkyOcclusionGrid | null = null;
  private lastCaseSound = 0;
  /** Cases of the player's own rounds waiting for their moment (pump / bolt), oldest first. */
  private readonly pendingCases: { at: number; def: WeaponDefinition }[] = [];
  private fxClock = 0;
  /**
   * The player's muzzle flash lighting the surroundings for a moment (high quality only). Made once
   * with the scene and kept in it (no shader rebuild per shot); dark between shots, so no lasting light.
   */
  readonly muzzleLight = new THREE.PointLight(0xffc68a, 0, 7, 2);
  private muzzleLightPeak = 0;
  /** Last case / flash per other shooter (a shotgun round arrives as one message per pellet). */
  private readonly lastShotFx = new Map<string, number>();
  readonly viewModel: ViewModelLayer;
  /** Local player's legs and waist, visible when looking down. */
  readonly body = new FirstPersonBody();
  private readonly bodyState: BodyState = {
    feet: new THREE.Vector3(),
    yaw: 0,
    eyeHeight: 0,
    velocity: new THREE.Vector3(),
    grounded: true,
  };
  readonly audio: AudioEngine;
  private readonly weaponAudio: WeaponAudio;
  /** Index of the simulation tick being run inside the current frame. */
  private tickInFrame = 0;
  /** Tick of the first sound-producing shot in this frame (-1 = none yet). */
  private frameShotTick = -1;

  private readonly input: GameInput;
  private readonly inputState = createInputState();
  /** What a dead player "presses": nothing. */
  private readonly deadInput = createInputState();
  private readonly timer = new THREE.Timer();
  private readonly loop = new FrameLoop((now) => this.frame(now));
  private loadingMap = false;
  private readonly sun: THREE.DirectionalLight;
  private readonly sky: SkyDome;
  private readonly skyEnv: THREE.Texture;
  private accumulator = 0;
  private readonly prevPos = new THREE.Vector3();
  private prevEyeHeight = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fps = 0;
  /** Frame times for the F3 overlay's 1 % low / p99 (measuring the game on the player's own GPU). */
  readonly frameStats = new FrameStats();
  private gpuName: string | null = null;

  /** `auto`: what automatic quality remembered (null: a level chosen by hand or in the link, no measuring). */
  constructor(container: HTMLElement, quality: QualityLevel, settings: Settings, auto: AutoState | null = null) {
    this.qualityLevel = quality;
    this.autoQuality = auto ? new AutoQualityMonitor(quality, auto) : null;
    this.settings = settings;
    this.matchSettings = loadMatchSettings();
    this.mode = parseMode(new URLSearchParams(location.search).get('mode')) ?? this.matchSettings.mode;
    const seedParam = new URLSearchParams(location.search).get('seed');
    this.seed = seedParam !== null && Number.isFinite(Number(seedParam)) ? Number(seedParam) : null;
    // `?objective=elimination|bomb` overrides the saved team match objective for this visit.
    this.matchSettings.objective = parseObjective(new URLSearchParams(location.search).get('objective')) ?? this.matchSettings.objective;
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const game = this;
    this.playerCombatant = {
      id: 'local',
      get alive() {
        return game.combat?.alive ?? false;
      },
      get position() {
        return game.player!.position;
      },
      get height() {
        return game.player!.height;
      },
      get team() {
        return game.combat?.team;
      },
    };
    const mapDef = findMap(settings.mapId);
    this.mapDef = mapDef;
    const preset = QUALITY_PRESETS[quality];

    this.renderer = new THREE.WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pixelRatio(preset.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // The map is static: shadows are rendered once after load, not every frame.
    this.renderer.shadowMap.autoUpdate = false;
    // World + view-model are drawn in two passes; clear manually once per frame.
    this.renderer.autoClear = false;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA_CONFIG.fov,
      window.innerWidth / window.innerHeight,
      CAMERA_CONFIG.near,
      mapDef.environment.viewDistance,
    );
    this.camera.rotation.order = 'YXZ';
    // Phase 31: characters near this camera get their full animated body.
    CHARACTER_VIEW.eye = this.camera.position;
    CHARACTER_VIEW.nearRange = CHARACTER_NEAR_RANGE[quality];
    this.lobbyBackdrop.setAspect(this.camera.aspect);
    this.viewModel = new ViewModelLayer(window.innerWidth / window.innerHeight);
    this.viewModel.initEnvironment(this.renderer);
    this.showWeaponModel(DEFAULT_LOADOUT[0]);
    this.scene.add(this.impacts.group);
    this.scene.add(this.blood.group);
    this.scene.add(this.fx.group);
    this.scene.add(this.casings.mesh);
    this.scene.add(this.allyMarkers.mesh);
    this.muzzleLight.name = 'MuzzleLight';
    this.scene.add(this.muzzleLight);
    this.scene.add(this.grenadeFx.group);
    this.scene.add(this.bombFx.group);
    this.scene.add(this.body.object);
    this.handGrenade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.1, 14),
      new THREE.MeshStandardMaterial({ color: 0x6f7780, roughness: 0.55, metalness: 0.1 }),
    );
    const handKey = new THREE.DirectionalLight(0xfff1dc, 2.2);
    handKey.position.set(0.6, 1, 0.4);
    this.handScene.add(this.handGrenade, handKey, new THREE.HemisphereLight(0xc9d4de, 0x4a4238, 1.6));
    // Sounds are synthesised in the background while the map downloads.
    this.audio = new AudioEngine(settings.volume, { srFireInterval: 60 / SR_01.fireRate });
    this.weaponAudio = new WeaponAudio(this.audio);
    // Phase 32: impact sounds by the material struck.
    this.weaponAudio.surfaceOf = (point, normal) => this.map?.collision.surfaceAt(point, normal) ?? null;
    // Spent cases ring on the floor (one at a time: a burst's cases don't pile up into noise).
    this.casings.onFloor = (kind, at) => {
      if (this.fxClock - this.lastCaseSound < 0.045) return;
      this.lastCaseSound = this.fxClock;
      this.weaponAudio.caseDrop(kind === 'shotgun', at, this.camera);
    };

    // Overcast late-afternoon look: gradient sky, sky reflections / ambient
    // from an environment map, a weaker sky fill and one warm key light.
    this.scene.background = HORIZON_COLOR.clone();
    this.scene.fog = new THREE.Fog(HORIZON_COLOR.clone(), mapDef.environment.fogNear, mapDef.environment.fogFar);
    const sunDir = new THREE.Vector3(28, 45, 18).normalize();
    this.sky = new SkyDome(sunDir);
    this.scene.add(this.sky.mesh);
    // Bound per material (reflective surfaces only), not as scene.environment.
    this.skyEnv = createSkyEnvironment(this.renderer, sunDir);
    this.scene.add(new THREE.HemisphereLight(0xc9d4de, 0x4a4238, 1.25));
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
    this.sun.position.copy(sunDir).multiplyScalar(55);
    this.sun.castShadow = preset.shadows;
    this.sun.shadow.mapSize.setScalar(preset.shadowMapSize);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.hud = new Hud(document.body);
    // Maps switch in place, so every map shares the same page link.
    this.hud.setMapOptions(MAPS, mapDef.id, (id) => void this.switchMap(id));
    this.hud.setFrameLimitOptions(FRAME_LIMIT_OPTIONS, settings.frameLimit, (limit) => this.setFrameLimit(limit));
    this.hud.setQualityOptions(QUALITY_OPTIONS, this.autoQuality ? 'auto' : quality, (q) => {
      // The renderer's antialiasing is fixed at creation, so apply by reloading (same link).
      // A level by hand stays as chosen; 자동 starts measuring over (what it learnt before is dropped).
      this.settings.quality = q === 'auto' ? null : q;
      if (q === 'auto') saveAutoState(null);
      saveSettings(this.settings);
      location.reload();
    });
    this.loop.setLimit(settings.frameLimit);
    // Weapons page: picking a card equips that loadout slot through the normal weapon system.
    this.hud.setWeaponOptions(DEFAULT_LOADOUT.map(menuWeapon), (slot) => this.weapons?.equipSlot(slot));
    this.hud.setWeaponOptionsEnabled(false);
    this.hud.menu.bindSelect('render-scale', RENDER_SCALE_OPTIONS.map((v) => ({ value: v, label: v === 1 ? '100% (기본)' : `${Math.round(v * 100)}%` })), this.renderScale, (v) => {
      this.renderScale = v;
      saveRenderScale(v);
      this.renderer.setPixelRatio(this.pixelRatio(QUALITY_PRESETS[this.qualityLevel].pixelRatioCap));
      this.onResize();
    });
    // Phase 30 손잡이: the first-person view mirrored for a left-handed player (display only).
    this.viewModel.setLeftHanded(loadHandedness() === 'left');
    this.hud.menu.bindSelect<Handedness>('handedness', [{ value: 'right', label: '오른손잡이 (기본)' }, { value: 'left', label: '왼손잡이' }], loadHandedness(), (v) => {
      saveHandedness(v);
      this.viewModel.setLeftHanded(v === 'left');
    });
    this.hud.menu.bindSelect('volume', VOLUME_OPTIONS, settings.volume, (v) => {
      this.settings.volume = v;
      saveSettings(this.settings);
      this.audio.setVolume(v);
    });
    // Same action as F3.
    this.hud.menu.bindToggle('stats', false, (on) => this.setStatsShown(on));
    // Weapon card images: rendered once, the first time the Weapons page is opened,
    // so the work happens in the menu on demand and never during play.
    this.hud.menu.onPageShown((page) => {
      if (page === 'loadout') this.renderThumbnails();
    });
    this.minimap = new Minimap(this.hud.root);
    // PC: keyboard + mouse with the pointer lock; phone / tablet: the touch controls (same input record).
    // Which one: the player's choice (조작 방식, kept), else detected from the device's pointers, touch
    // points, screen and orientation (DeviceMode), and in auto mode from the input actually used.
    this.inputModeSetting = loadInputMode();
    this.deviceInfo = classify(readSignals());
    const touchMode = resolveTouch(this.inputModeSetting, this.deviceInfo);
    document.documentElement.classList.toggle('touch', touchMode);
    this.touchSettings = loadTouchSettings();
    this.input = new GameInput(
      this.renderer.domElement,
      this.hud.root,
      touchMode,
      (locked) => this.onLockChange(locked),
      {
        onPause: () => this.input.release(),
        onBoard: (held) => (this.scoreboardHeld = held),
        onBuy: () => this.openBuyMenu(),
        onMinimap: () => this.minimap.cycleZoom(),
      },
      this.touchSettings,
    );
    this.touchLayout = loadTouchLayout();
    if (this.input.touch) this.input.touch.layout = this.touchLayout;
    this.input.touch?.applySettings(this.touchSettings);
    this.applyTouchConveniences();
    // The touch page is bound on every device (its sliders show once the touch controls are on).
    this.refreshTouchPage = this.hud.menu.setTouchControls(this.touchSettings, (t) => {
      this.input.touch?.applySettings(t);
      saveTouchSettings(t);
      this.applyTouchConveniences();
      // Gyro switched on here (a tap): asked for now; off: let go of the sensor.
      if (t.gyro === 1 && (this.gyro.status === 'off' || this.gyro.status === 'unsupported' || this.gyro.status === 'denied')) {
        this.gyro.status = 'off';
        this.enableGyro();
      } else if (t.gyro === 0) this.gyro.disable();
      this.showGyroStatus();
      this.applyPower();
    });
    this.showGyroStatus();
    this.hud.menu.setPlatformStats(describePlatformStats(loadPlatformStats()));
    this.watchBattery();
    this.loop.setPowerCap(this.powerSaving ? 30 : null);
    // 버튼 배치 편집 (touch controls only).
    this.layoutEditor = new TouchLayoutEditor(document.body);
    this.hud.menu.setTouchLayoutEditor(() => this.openLayoutEditor());
    this.hud.menu.setTouchLayoutState(!!this.touchLayout);
    this.hud.menu.bindSelect<InputModeSetting>(
      'input-mode',
      [
        { value: 'auto', label: '자동 감지' },
        { value: 'pc', label: 'PC (키보드·마우스)' },
        { value: 'mobile', label: '모바일 (터치)' },
      ],
      this.inputModeSetting,
      (m) => {
        this.inputModeSetting = m;
        saveInputMode(m);
        this.deviceInfo = classify(readSignals());
        this.applyTouchMode(resolveTouch(m, this.deviceInfo));
      },
    );
    this.showInputModeInfo();
    // Auto mode: the kind of input actually used (outside play) switches the controls to match.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (this.inputModeSetting !== 'auto' || urlTouchOverride() !== null || this.input.active) return;
        const t = touchFromInput(e, this.input.touchMode, readSignals());
        if (t !== null) this.applyTouchMode(t);
      },
      true,
    );
    // Controls page: sensitivity + key bindings, applied immediately, stored apart from the settings record.
    const controls = loadControls();
    this.input.sensitivity = controls.sensitivity;
    this.input.bindings = controls.bindings;
    this.hud.menu.setControls(controls, (c) => {
      this.input.sensitivity = c.sensitivity;
      this.input.bindings = c.bindings;
      saveControls(c);
    });
    this.hud.onStart(() => this.input.requestLock());
    // GRID shop / inventory / missions: menu pages over the economy backend.
    this.gridStore = new GridStore(this.hud.menu, {
      backend: this.economy,
      requestPreviews: (skins, onPreview) => void this.renderSkinPreviews(skins, onPreview),
    });
    // Multiplayer lobby (멀티플레이 page) and the GRID lobby (first screen) over it.
    new Lobby(this.hud.menu, this, new MultiplayerPanel(this.hud.menu, this));
    // GRID sign-in (off for now: ACCOUNTS_ENABLED).
    if (ACCOUNTS_ENABLED)
      new AccountPanel(this.hud.menu.root, [this.hud.menu.pageElement('shop'), this.hud.menu.pageElement('inventory'), this.hud.menu.pageElement('missions')], this.accountSession);
    this.economy.onChange = (a) => this.setAccount(a);
    void this.economy
      .getAccount()
      .then((a) => this.setAccount(a))
      .catch((err) => console.warn('[grid] account unavailable: default looks, no shop', err))
      // Then look for an account server (none: the offline record stays, the game is unaffected).
      .finally(() => {
        if (ACCOUNTS_ENABLED) void this.accountSession.start();
      });
    this.matchHud = new MatchHud(
      this.hud.root,
      () => {
        this.restartMatch();
        this.input.requestLock();
      },
      () => this.restartMatch(),
      () => this.resultsToLobby(),
    );
    this.buyMenu = new BuyMenu(this.hud.root, {
      onBuy: (id) => void this.buy(id),
      onReady: () => this.confirmReady(),
      onClose: () => this.closeBuyMenu(true),
    });
    // A failed re-lock after the buy menu (no click to grant it) falls back to the normal pause menu.
    document.addEventListener('pointerlockerror', () => {
      if (!this.input.active && !this.buyMenuOpen && this.hasStarted) {
        this.hud.setPaused(true);
        this.hud.setReady('일시정지됨');
      }
    });
    this.teamHud = new TeamHud(
      this.hud.root,
      () => {
        this.restartMatch();
        this.input.requestLock();
      },
      () => this.restartMatch(),
      () => this.resultsToLobby(),
    );
    this.bindMatchOptions();
    this.hud.menu.setForfeit(false, () => void this.forfeitMatch());
    this.renderer.domElement.addEventListener('click', () => {
      if (this.player && !this.loadingMap && !this.input.active) this.input.requestLock();
    });

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.setStatsShown(!this.hud.statsVisible);
      } else if (e.code === 'KeyM' && !e.repeat && this.input.active) {
        // Minimap zoom (fixed key, like F3 / F4).
        this.minimap.cycleZoom();
      } else if (e.code === 'F4' && this.input.active && this.combat?.alive !== false && this.mode === 'training') {
        e.preventDefault();
        this.respawn();
      } else if (e.code === 'Tab') {
        e.preventDefault();
        // Alt+Tab / Cmd+Tab switch windows: their key-up never reaches the page.
        if (!e.altKey && !e.metaKey) this.scoreboardHeld = true;
      } else if (e.code === 'KeyB' && !e.repeat && this.teamMatch?.buyOpen) {
        // B toggles the buy menu during the prep phase (closing re-captures the mouse).
        if (this.buyMenuOpen) this.closeBuyMenu(true);
        else if (this.input.active) this.openBuyMenu();
      } else if (e.code === 'Escape' && this.buyMenuOpen) {
        // Esc: leave the buy menu for the normal pause menu.
        this.closeBuyMenu(false);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') this.scoreboardHeld = false;
    });
    // The board shows while Tab is held: a release the page never saw (focus left with Tab down) must not keep it open.
    window.addEventListener('blur', () => (this.scoreboardHeld = false));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.scoreboardHeld = false;
    });
  }

  async start(): Promise<void> {
    // Weapon GLBs download alongside the map; the game is ready once both are in.
    // Every weapon model (the team match buy menu can issue any of them).
    // With the knife items' models (small) and the lighter third-person files: ready before anyone shows them.
    const views = [...Object.values(WEAPONS).map((d) => d.view), ...Object.values(KNIFE_MODEL_VIEWS)];
    this.weaponModels = preloadWeaponViews([...views, ...thirdPersonViews(views)]);
    // Bot character models (small): in before the first match is set up.
    this.agentModels = preloadAgentModels();
    // The lobby's figure is the operator file the bots preload: it appears once that is in.
    void this.agentModels.then(() => this.lobbyBackdrop.figureReady());
    // Ambient pigeons (scenery only); a failed download just means none.
    void preloadPigeons();
    if (!(await this.loadMapInto(this.mapDef))) return;
    this.timer.connect(document);
    this.loop.start();
    document.addEventListener('visibilitychange', this.syncBackgroundTicker);
  }

  /** Worker timer that keeps a hidden host tab running the room's match (browsers stop animation frames there). */
  private backgroundTicker: Worker | null = null;
  private syncBackgroundTicker = (): void => {
    const want = document.hidden && !!this.netHost;
    if (want && !this.backgroundTicker) {
      const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33);'], { type: 'text/javascript' }));
      const w = new Worker(url);
      URL.revokeObjectURL(url);
      let last = performance.now();
      w.onmessage = () => {
        const now = performance.now();
        const dt = (now - last) / 1000;
        last = now;
        if (document.hidden) this.frame(now, dt);
      };
      this.backgroundTicker = w;
    } else if (!want && this.backgroundTicker) {
      this.backgroundTicker.terminate();
      this.backgroundTicker = null;
    }
  };

  /** Swaps the current map for another one without reloading the page. */
  async switchMap(id: string): Promise<void> {
    const def = findMap(id);
    if (this.loadingMap || def.id === this.mapDef.id) return;
    this.input.release();
    this.teardownMode();
    this.nav = null;
    this.tacticalMap = null;
    this.teamSpawns = null;
    if (this.combat) this.hitscan?.unregister(this.combat);
    this.combat = null;
    this.spawnPoint = null;
    this.lastHit = '';
    this.grenades = null;
    this.grenadeFx.clear();
    // The pigeons live under the map root: disposed with it.
    this.pigeons = null;
    if (this.map) disposeMap(this.map);
    this.map = null;
    this.player = null;
    this.hitscan = null;
    this.weapons = null;
    this.impacts.clear();
    this.blood.clear();
    this.blood.setWorld(null);
    this.mapDef = def;
    this.settings.mapId = def.id;
    saveSettings(this.settings);
    await this.loadMapInto(def);
  }

  setFrameLimit(limit: FrameLimit): void {
    this.settings.frameLimit = limit;
    saveSettings(this.settings);
    this.loop.setLimit(limit);
  }

  /** Performance overlay + gameplay zone markers (F3 or the settings toggle). */
  setStatsShown(show: boolean): void {
    this.hud.setStatsVisible(show);
    if (this.map) this.map.zoneMarkers.visible = show;
  }

  private async loadMapInto(def: MapDefinition): Promise<boolean> {
    this.loadingMap = true;
    this.hud.setMapSelectEnabled(false);
    this.hud.setWeaponOptionsEnabled(false);
    // Real download progress when the server reports a size; otherwise an indeterminate bar.
    this.hud.setLoading('다운로드 중', def.name, null);
    let map: LoadedMap;
    try {
      const t0 = performance.now();
      // Map dressing: full, or without the visual-only layer at low quality (?dressing=none: the bare
      // map file, for comparisons). Collision is the same at every quality.
      const param = new URLSearchParams(location.search).get('dressing');
      const dressing = param === 'none' ? 'none' : this.quality === 'low' ? 'low' : 'full';
      map = await loadMap(
        def,
        (r) => this.hud.setLoading('다운로드 중', def.name, r),
        () => this.hud.setLoading('맵 데이터 준비 중 (충돌 · 조명)', def.name, null),
        { dressing },
      );
      this.mapLoadMs = performance.now() - t0;
      console.info(`[map:${def.id}] loaded in ${this.mapLoadMs.toFixed(0)} ms`, map.stats);
    } catch (err) {
      console.error(err);
      this.hud.setError(`맵을 불러오지 못했습니다: ${def.url}`);
      this.loadingMap = false;
      this.hud.setMapSelectEnabled(true);
      return false;
    }
    this.map = map;
    this.nav = null;
    // The minimap layout (and the walkable grid) now, behind the loading screen: no hitch in play.
    this.prepareMinimap(map, def.id);
    const surfaces = enhanceMapMaterials(map.root, this.quality, this.skyEnv);
    // Phase 31: ground level for the wall-base grime: where the players stand at the spawns (median).
    const spawnYs = [...map.attackSpawns, ...map.defenseSpawns].map((sp) => sp.position.y).sort((a, b) => a - b);
    setSurfaceGround(spawnYs.length ? spawnYs[spawnYs.length >> 1] : map.playBounds.min.y);
    console.info(`[map:${def.id}] surfaces`, surfaces);
    // Sky light under cover (medium / high: low keeps every surface fully lit and skips the bake).
    if (this.quality !== 'low') {
      const b = map.playBounds.clone();
      b.min.y -= 1;
      b.max.y += 4;
      this.skyGrid = bakeSkyOcclusion((from, dir, max) => map.collision.raycast(from, dir, max), b);
      setSkyOcclusion(this.skyGrid, def.environment.skyFloor ?? 0.6, def.environment.reflectFloor ?? 0.45);
      console.info(`[map:${def.id}] sky occlusion ${this.skyGrid.cells} cells, ${this.skyGrid.ms.toFixed(0)} ms`);
    } else {
      this.skyGrid = null;
      setSkyOcclusion(null);
    }
    this.scene.add(map.root);
    const env = def.environment;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = env.fogNear;
    fog.far = env.fogFar;
    this.camera.far = env.viewDistance;
    this.camera.updateProjectionMatrix();
    this.fitShadowToMap(map.playBounds);
    void Pigeons.create(map, def.id).then((p) => {
      if (this.map === map) this.pigeons = p;
    });

    this.player = new PlayerController(map.collision);
    this.hitscan = new HitscanSystem(map.collision);
    this.grenades = this.createGrenades(map);
    this.blood.setWorld(map.collision);
    this.weapons = new WeaponSystem(DEFAULT_LOADOUT, this.player, this.hitscan);
    this.combat = new PlayerCombat(this.player);
    this.combat.onDamage = (e) => this.onPlayerDamaged(e);
    this.hitscan.register(this.combat);
    await Promise.all([this.weaponModels, this.agentModels]);
    this.showWeaponModel(this.weapons.weapon.def);
    this.updateLoadoutHud();
    this.weapons.events = {
      onEquip: (weapon, slot) => {
        // A different weapon: the one in hand is put away first (inside the new one's draw time).
        this.showWeaponModel(weapon.def, weapon.def !== this.shownDef ? holsterTime(weapon.def) : 0);
        this.weaponAudio.onEquip(weapon);
        this.updateLoadoutHud(slot);
      },
      onShot: (result, _origin, dir, weapon, pellet) => {
        // Multiplayer: the host shows everyone this round; a room member's round is resolved by the host.
        this.netHost?.broadcastShot('local', weapon.def.id, _origin, result);
        this.netClient?.shot(weapon.def.id, _origin, dir, this.weapons?.drawCount);
        // Rounds resolved in later ticks of the same frame keep their real spacing.
        if (this.frameShotTick < 0) this.frameShotTick = this.tickInFrame;
        const delay = (this.tickInFrame - this.frameShotTick) / SIM_CONFIG.tickRate;
        // A shotgun round: one blast, one kick; every pellet keeps its own hit, tracer and impact.
        // (No pellet index = a single-bullet round.)
        if (!pellet) {
          // Fired while the switch was still putting the last weapon away (Phase 30: a drawn weapon fires at
          // once): the new one is in the hands now.
          this.viewModel.finishSwitch();
          this.weaponAudio.onShot(weapon, result, delay, this.camera, false);
          this.viewModel.onShot(weapon.def.category, weapon.def.view.feel);
          // Phase 32: the eye takes the shot too (roll and a small push; the aim is the recoil's own), each kind
          // of weapon its own strength, scaled by the weapon's own kick.
          this.cameraMotion.shot(SHOT_SHAKE[weapon.def.category] * (weapon.def.view.feel?.kick ?? 1), Math.random() < 0.5 ? -1 : 1);
          // The spent case: out of the port now, or when the pump / bolt is worked.
          if (weapon.def.category !== 'melee') this.pendingCases.push({ at: this.fxClock + EJECT_DELAY[weapon.def.category], def: weapon.def });
        }
        if (weapon.def.category !== 'melee' && this.viewModel.muzzleInWorld(this.camera, _muzzleWorld)) {
          this.fx.tracer(_muzzleWorld, result.kind === 'miss' ? result.end : result.point);
          if (!pellet && !this.perfPriority) {
            this.muzzleLight.position.copy(_muzzleWorld);
            this.muzzleLightPeak = MUZZLE_LIGHT[weapon.def.category];
          }
        }
        // Holes and dust only on the map: a decal would float in the air once a dummy falls.
        if (result.kind === 'world') this.worldImpact(result.point, result.normal);
        if (result.kind === 'target') {
          const kill = !result.target.alive;
          this.blood.spawn(result.point, dir, result.zone === 'head');
          // One marker and hit sound per round, however many pellets hit (shown at the end of the frame).
          this.hitFeedback.add(result.zone === 'head', kill, delay + 0.02);
          this.lastHit = `${result.zone} ${result.damage} @ ${result.distance.toFixed(1)} m${kill ? '  KILL' : ''}`;
        }
        if (import.meta.env.DEV && this.debugShots) console.debug('[shot]', result.kind, 'distance' in result ? result.distance.toFixed(2) : '');
      },
      onDryFire: () => this.weaponAudio.onDryFire(this.weapons!.weapon),
      onReloadEnd: () => this.weaponAudio.onReloadEnd(this.weapons!.weapon),
    };
    this.setupMode();
    this.beginMode();
    this.lobbyBackdrop.camera.far = this.camera.far;
    this.lobbyBackdrop.setMap(map, def.lobby);

    // Compile shaders and bake the static shadow map before the first frame.
    this.renderer.compile(this.scene, this.camera);
    this.renderer.compile(this.viewModel.scene, this.viewModel.camera);
    this.renderer.shadowMap.needsUpdate = true;

    const s = map.stats;
    console.info(
      `[map:${def.id}] ${s.sourceMeshes} meshes -> ${s.drawCalls} batches, ${s.triangles} tris, collider ${s.colliderTriangles} tris, ` +
        `${map.attackSpawns.length} ATK / ${map.defenseSpawns.length} DEF spawns`,
    );
    this.loadingMap = false;
    this.hud.setMapSelectEnabled(true);
    // Team match: weapons come from the buy menu, not from the menu's Weapons page.
    this.hud.setWeaponOptionsEnabled(!this.teamMatch);
    this.hud.setReady(this.hasStarted ? '일시정지됨' : '준비 완료');

    this.hud.setHealth(this.player.health);
    this.updateWeaponHud();
    return true;
  }

  /**
   * Puts the player at a spawn, alive. `keepWeapons` (team match survivor):
   * the weapons keep their magazines and reserves; otherwise every weapon is
   * refilled.
   */
  respawn(keepWeapons = false): void {
    if (!this.map || !this.player) return;
    const spawn = this.teamMatch ? (this.teamSpawns ? this.spawnsOf(this.localTeam)[0] : undefined) : this.squad ? this.deathmatchSpawn() : this.safeSpawn(this.map);
    this.spawnPoint = spawn ?? null;
    const pos = spawn ? spawn.position.clone() : this.map.playBounds.getCenter(new THREE.Vector3());
    // Spawn empties sit slightly above the floor; drop onto it from a little higher.
    pos.y += 0.1;
    this.player.teleport(pos, spawn?.yaw ?? 0);
    if (keepWeapons) this.weapons?.clearTransient();
    else this.weapons?.resetForRespawn();
    this.viewModel.resetMotion();
    this.body.reset();
    // A team match survivor keeps the armour left on the vest (LOADOUT_RULES).
    this.combat?.reset(keepWeapons && LOADOUT_RULES.keepOnSurvive.armor);
    this.hud.setDeath(null, RESPAWN_DELAY);
    this.trainingRange?.reset();
    this.impacts.clear();
    this.blood.clear();
    this.fx.clear();
    this.casings.clear();
    this.pendingCases.length = 0;
    this.prevPos.copy(this.player.position);
    this.prevEyeHeight = this.player.eyeHeight;
  }

  /** Builds what the current mode needs on the loaded map: dummies, or bots + a fresh match. */
  private setupMode(): void {
    const map = this.map;
    const hitscan = this.hitscan;
    if (!map || !hitscan) return;
    this.teardownMode();
    const dm = this.mode === 'deathmatch';
    // Round modes: 5v5 and 1대1 (a two-seat TeamMatch).
    const team = this.mode === 'team' || this.mode === 'duel';
    const duel = this.mode === 'duel';
    this.duelWait = null;
    if (this.netClient) {
      // Multiplayer member: everyone else comes from the host (puppets); the match is the host's.
      this.match = null;
      this.teamMatch = null;
      hitscan.friendlyFire = !team;
      const t = team ? this.localTeam : undefined;
      if (this.combat) this.combat.team = t;
      if (this.weapons) this.weapons.team = t;
      if (team) this.applyBuyLoadout();
    } else if (!dm && !team) {
      this.trainingRange = new TrainingRange(map, this.homeSpawn(map), hitscan);
      this.scene.add(this.trainingRange.group);
      this.trainingStats.reset();
      for (const t of this.trainingRange.targets)
        t.onHit = (applied, killed, info) => {
          if (info.sourceId === 'local') this.trainingStats.hit(applied, killed, info.zone === 'head');
        };
    } else {
      // Built once per map and reused by every match and round.
      this.nav ??= new NavGrid(map);
      console.info(`[bots] nav grid ${this.nav.walkable.length} cells in ${this.nav.buildMs.toFixed(0)} ms`);
      // A fresh seeded stream per match: the same seed replays the same bot choices.
      const rand = this.seed === null ? Math.random : seededRandom(this.seed);
      // Multiplayer host: a bot for every place in the room (other players take them over).
      const bots = this.netHost ? ROOM_CAPACITY.deathmatch - 1 : this.matchSettings.bots;
      const squad = new BotSquad(map, this.nav, hitscan, duel ? DUEL_ROSTER : team ? TEAM_ROSTER : bots, [AR_01], rand, this.matchSettings.botLook);
      // Team match: deaths last until the round ends.
      squad.respawns = !team;
      squad.events = {
        onShot: (bot, result, origin, dir, weapon, muzzle) => {
          this.netHost?.broadcastShot(bot.id, weapon.def.id, origin, result);
          this.weaponAudio.onRemoteShot(weapon, origin, result, this.camera);
          this.otherShotFx(bot.id, weapon.def, muzzle, dir, result);
        },
        onDamage: (bot, e) => {
          this.netHost?.onBotDamaged(bot, e);
          this.recordDamage(e.sourceId, bot.id, e.taken);
          if (!e.killed) return;
          const credited = (this.match?.recordKill(e.sourceId, bot.id, e.weaponId, e.zone === 'head') ?? false) || (this.teamMatch?.recordKill(e.sourceId, bot.id, e.weaponId, e.zone === 'head') ?? false);
          if (credited) this.onCreditedKill(e.sourceId, bot.id);
        },
      };
      for (const b of squad.bots) {
        b.sightBlocked = (a, c) => this.grenades?.sightBlocked(a, c) ?? false;
        b.setDifficulty(this.matchSettings.botDifficulty);
      }
      this.squad = squad;
      this.scene.add(squad.group);
      if (team) {
        // The player is BLUE; with friendly fire off, rounds pass through teammates.
        hitscan.friendlyFire = false;
        if (this.combat) this.combat.team = this.localTeam;
        if (this.weapons) this.weapons.team = this.localTeam;
        this.teamSpawns ??= this.buildTeamSpawns(map, this.nav);
        const ms = this.matchSettings;
        this.teamMatch = new TeamMatch(
          duel
            ? { ...DEFAULT_TEAM_MATCH, teamSize: 1, economy: null, objective: 'elimination', ...DUEL_RULES }
            : {
            ...DEFAULT_TEAM_MATCH,
            roundsToWin: ms.roundsToWin,
            roundTime: ms.roundTime,
            // A map without bomb sites can only be played to elimination.
            objective: ms.objective === 'bomb' && map.bombSites.length > 0 ? 'bomb' : 'elimination',
          }, [
          { id: 'local', name: 'YOU', team: 'blue', isPlayer: true },
          ...squad.bots.map((b) => ({ id: b.id, name: b.name, team: b.team as Team, isPlayer: false })),
        ]);
        if (this.teamMatch.bombMode) {
          this.bomb = new BombObjective(map.bombSites);
          this.tacticalMap ??= new TacticalMap(map, this.nav, map.bombSites);
          console.info(`[bots] tactical map: ${this.tacticalMap.sites.map((s) => `${s.name} ${s.plantSpots.length} plant / ${s.entrances.length} ways in / ${s.holds.length} holds`).join(', ')} in ${this.tacticalMap.buildMs.toFixed(0)} ms`);
          const director = new TacticalDirector(this.tacticalMap, rand);
          this.director = director;
          for (const b of squad.bots) b.onSpot = (e) => director.report(b.team as Team, e.position);
        }
      } else {
        this.match = new Match(this.matchSettings, [{ id: 'local', name: 'YOU', isPlayer: true }, ...squad.bots.map((b) => ({ id: b.id, name: b.name, isPlayer: false }))]);
      }
    }
    this.matchHud.setVisible(dm);
    this.matchHud.hideResults();
    this.teamHud.setVisible(team);
    this.teamHud.hideResults();
    this.hud.setDeathNote(null);
    this.hud.menu.setMatchOptionsVisible(dm);
    this.hud.menu.setTeamOptionsVisible(team);
    this.hud.menu.setBotOptionsVisible(dm || team);
    if (!this.loadingMap) this.hud.setWeaponOptionsEnabled(!team);
    this.beginMatchRecord();
    this.teamWait = null;
    this.appliedBots = this.botsAllowed;
    // Everyone is seated again one by one: the team wait is judged once they all are (by teamHeld), not
    // between two seats (a half-seated room would look short of players and start the match over again).
    this.seatingRoom = true;
    try {
      this.netHost?.onSetup();
    } finally {
      this.seatingRoom = false;
    }
    this.syncBench();
  }

  /** Places everyone for the mode just set up: a first round (team), or spread out (deathmatch). */
  private beginMode(): void {
    if (this.netClient) {
      // Until the host places this player.
      this.respawn();
      return;
    }
    if (this.teamMatch) {
      this.startRound();
      return;
    }
    this.respawn();
    this.squad?.spawnAll([this.player!.position]);
  }

  /**
   * Team match round start: every combatant back at its team's spawn, alive
   * at full health with full ammo and no AI memory; effects cleared. The
   * hitscan is instant and nothing is scheduled for later, so nothing from
   * the previous round can land in this one.
   */
  private startRound(carryOver = false): void {
    const squad = this.squad;
    const spawns = this.teamSpawns;
    if (!squad || !spawns) return;
    this.closeBuyMenu(false, true);
    // Gear between rounds (LOADOUT_RULES): a survivor keeps weapons (with their ammo);
    // otherwise, at the start of a match and at the half-time side swap, back to the default issue.
    // Money carries over (the swap resets it: TeamMatch).
    const tm = this.teamMatch;
    const swapped = !!tm && tm.swappedAtRound === tm.round;
    const kept = this.buyLoadout.carryOver(carryOver && !swapped && !!this.combat?.alive);
    if (kept) this.playerSlotKeys = this.buyLoadout.weapons().map((e) => e.slotKey);
    else this.applyBuyLoadout();
    this.netHost?.onRoundStart(carryOver, swapped);
    this.buyMenu.clearFeedback();
    this.clearGrenades();
    this.respawn(kept);
    const next: Record<Team, number> = { blue: 1, red: 0 };
    const centre = (t: Team) => this.spawnsOf(t).reduce((a, s) => a.add(s.position), new THREE.Vector3()).multiplyScalar(1 / this.spawnsOf(t).length);
    const roam: Record<Team, THREE.Vector3> = { blue: centre('red'), red: centre('blue') };
    for (const b of squad.bots) {
      const t = b.team as Team;
      const list = this.spawnsOf(t);
      const s = list[next[t]++ % list.length];
      squad.spawnAt(b, s.position, s.yaw);
      b.roamTarget = roam[t];
      b.useKey = false;
    }
    this.resetBomb();
    TacticalDirector.clear(squad.bots);
    this.director?.newRound();
    this.liveTime = 0;
    this.spectateIndex = 0;
    this.hud.setDeathNote(null);
  }

  /**
   * Spawn spots of `team` this round. teamSpawns.blue holds the map's attack
   * side, .red its defence side; with the bomb objective a team uses the
   * side it plays this round (they swap at half time).
   */
  private spawnsOf(team: Team): SpawnPoint[] {
    const s = this.teamSpawns!;
    const attack = this.teamMatch?.bombMode ? this.teamMatch.attackers : 'blue';
    return team === attack ? s.blue : s.red;
  }

  /** Round start: the C4 goes to one attacker (rotating through the side each round, so it is reproducible). */
  private resetBomb(): void {
    const tm = this.teamMatch;
    const bomb = this.bomb;
    this.bombFx.clear();
    if (!tm || !bomb || !this.player) return;
    const carriers: { id: string; position: THREE.Vector3 }[] = [];
    if (tm.attackers === 'blue') carriers.push({ id: 'local', position: this.player.position });
    for (const b of this.squad?.bots ?? []) if (b.team === tm.attackers && !b.benched) carriers.push({ id: b.id, position: b.position });
    const pick = carriers[(tm.round - 1) % carriers.length];
    bomb.reset(pick?.id ?? null, pick?.position ?? this.player.position);
  }

  /** Everyone as the bomb objective sees them this tick. */
  private bombActors(tm: TeamMatch): BombActor[] {
    const out: BombActor[] = [];
    const p = this.player;
    const c = this.combat;
    if (p && c) {
      out.push({
        id: 'local',
        side: tm.attackers === 'blue' ? 'attack' : 'defense',
        alive: c.alive,
        position: p.position,
        speed: Math.hypot(p.velocity.x, p.velocity.z),
        use: this.inputState.use && this.input.active && !this.buyMenuOpen,
        hits: c.hits,
      });
    }
    for (const b of this.squad?.bots ?? []) {
      out.push({
        id: b.id,
        side: b.team === tm.attackers ? 'attack' : 'defense',
        alive: b.alive,
        position: b.position,
        speed: Math.hypot(b.controller.velocity.x, b.controller.velocity.z),
        use: b.useKey,
        hits: b.combat.hits,
      });
    }
    return out;
  }

  /** Bomb objective: the team plans (a couple of times a second) from what each team may know. */
  private stepDirector(tick: number, tm: TeamMatch): void {
    const d = this.director;
    const bomb = this.bomb;
    const squad = this.squad;
    if (!d || !bomb || !squad) return;
    this.liveTime += tick;
    const centre = (t: Team) => this.spawnsOf(t).reduce((a, s) => a.add(s.position), new THREE.Vector3()).multiplyScalar(1 / Math.max(this.spawnsOf(t).length, 1));
    d.update(tick, { attackers: tm.attackers, bots: squad.bots, bomb, liveTime: this.liveTime, attackSpawn: centre(tm.attackers), defenseSpawn: centre(tm.defenders) });
  }

  /** One tick of the C4 objective in a live round: plant / defuse / pickup / timer, and what they decide. */
  private stepBomb(tick: number): void {
    const tm = this.teamMatch;
    const bomb = this.bomb;
    if (!tm || !bomb || tm.phase !== 'live') return;
    for (const e of bomb.step(tick, this.bombActors(tm))) {
      switch (e.type) {
        case 'plant-start':
        case 'defuse-start':
          this.bombSound('c4.press', e.id);
          break;
        case 'plant-cancel':
        case 'defuse-cancel': {
          // A bot lets go of the key for a tick so it can start again.
          const b = this.squad?.bots.find((x) => x.id === e.id);
          if (b) b.releaseUse = true;
          break;
        }
        case 'planted':
          tm.bombPlanted(e.id);
          this.bombSound('c4.press', e.id);
          break;
        case 'defused':
          this.weaponAudio.world('c4.defused', bomb.position, 0.8, this.camera, 80);
          tm.bombDefused(e.id, this.teamAlive());
          break;
        case 'exploded':
          this.explodeBomb(e.at);
          tm.bombExploded(this.teamAlive());
          break;
        default:
          break;
      }
    }
  }

  private bombSound(id: 'c4.press', who: string): void {
    if (who === 'local') this.weaponAudio.local(id, 0.6);
    else if (this.bomb) this.weaponAudio.world(id, this.bomb.position, 0.6, this.camera, 40);
  }

  /** The C4 goes off: everyone within BOMB_CONFIG.explosionRadius takes damage falling off with distance (walls do not shield). */
  private explodeBomb(at: THREE.Vector3): void {
    this.bombFx.explode(at);
    this.weaponAudio.world('c4.explode', at, 1, this.camera, 400);
    this.netHost?.boom(at);
    const victims: { combat: PlayerCombat; pos: THREE.Vector3 }[] = [];
    if (this.combat && this.player) victims.push({ combat: this.combat, pos: this.player.position });
    for (const b of this.squad?.bots ?? []) victims.push({ combat: b.combat, pos: b.position });
    for (const v of victims) {
      if (!v.combat.alive) continue;
      const centre = new THREE.Vector3(v.pos.x, v.pos.y + 1, v.pos.z);
      const d = centre.distanceTo(at);
      if (d >= BOMB_CONFIG.explosionRadius) continue;
      const amount = Math.round(BOMB_CONFIG.explosionDamage * (1 - d / BOMB_CONFIG.explosionRadius));
      // No kill credit for the bomb (as in CS): the source is the C4, not the planter.
      v.combat.applyDamage({ amount, zone: 'body', sourceId: 'c4', weaponId: 'c4', point: at.clone(), direction: centre.sub(at).normalize(), distance: d });
    }
  }

  /** What the player may know about the bomb (attackers know the carrier; everyone hears the plant). */
  private bombHud(): BombHudState | null {
    const tm = this.teamMatch;
    const bomb = this.bomb;
    const p = this.player;
    if (!tm || !bomb || !p) return null;
    const attacker = tm.attackers === this.localTeam;
    const alive = !!this.combat?.alive;
    const out: BombHudState = { side: attacker ? '공격 · C4 설치' : '방어 · C4 저지', status: '', cls: '', timer: null, hint: '', progress: null };
    switch (bomb.state) {
      case 'carried':
        if (attacker) {
          out.cls = 'carry';
          out.status = bomb.carrier === 'local' ? 'C4 보유' : `C4: ${tm.name(bomb.carrier ?? '')} 보유`;
          if (bomb.carrier === 'local' && alive && tm.phase === 'live') {
            const site = bomb.siteAt(p.position);
            out.hint = site ? `${site} 사이트 — ${this.useKeyLabel} 길게: C4 설치` : `A / B 사이트에서 ${this.useKeyLabel} 길게: C4 설치`;
          }
        }
        break;
      case 'dropped':
        if (attacker) {
          out.cls = 'dropped';
          out.status = 'C4 떨어짐 — 주워서 운반';
        }
        break;
      case 'planted': {
        out.cls = 'planted';
        out.status = `C4 설치됨 · ${bomb.site} 사이트`;
        out.timer = bomb.timeLeft;
        const near = Math.hypot(p.position.x - bomb.position.x, p.position.z - bomb.position.z) <= BOMB_CONFIG.defuseRange;
        if (!attacker && alive && tm.phase === 'live') out.hint = near ? `${this.useKeyLabel} 길게: C4 해체 (${BOMB_CONFIG.defuseTime}초)` : `${bomb.site} 사이트로 가서 해체`;
        break;
      }
      case 'defused':
        out.cls = 'defused';
        out.status = 'C4 해체됨';
        break;
      case 'exploded':
        out.cls = 'exploded';
        out.status = 'C4 폭파';
        break;
    }
    if (bomb.planting?.id === 'local') out.progress = { label: 'C4 설치 중', value: bomb.plantProgress ?? 0 };
    if (bomb.defusing?.id === 'local') out.progress = { label: 'C4 해체 중', value: bomb.defuseProgress ?? 0 };
    return out;
  }

  /** Living combatants per team (the player counts for BLUE). */
  teamAlive(): Record<Team, number> {
    const n: Record<Team, number> = { blue: 0, red: 0 };
    if (this.netClient) {
      if (this.combat?.alive) n[this.localTeam]++;
      for (const p of this.netClient.puppets.all.values()) if (p.alive && (p.team === 'blue' || p.team === 'red')) n[p.team]++;
      return n;
    }
    if (this.combat?.alive) n.blue++;
    for (const b of this.squad?.bots ?? []) if (b.alive && b.team) n[b.team as Team]++;
    return n;
  }

  /**
   * TeamMatchConfig.teamSize spawn spots per team: BLUE on the map's attack
   * spawns, RED on the defence spawns (the two ends of the map), each spot
   * checked to fit a standing capsule and to be on the walk grid. Missing
   * spots are filled from walkable cells near that team's others. Everyone
   * faces the enemy side.
   */
  private buildTeamSpawns(map: LoadedMap, nav: NavGrid): Record<Team, SpawnPoint[]> {
    const size = DEFAULT_TEAM_MATCH.teamSize;
    const lists: Record<Team, THREE.Vector3[]> = { blue: [], red: [] };
    const source: Record<Team, SpawnPoint[]> = { blue: map.attackSpawns, red: map.defenseSpawns };
    for (const t of TEAMS) {
      for (const s of source[t]) if (this.spawnFits(map, s.position) && nav.nearestWalkable(s.position) >= 0) lists[t].push(s.position.clone());
    }
    for (const t of TEAMS) {
      const list = lists[t];
      // A side with no usable spawn starts on a walkable cell far from the other side.
      if (list.length === 0) {
        const other = lists[otherTeam(t)][0];
        let best = -1;
        let bestD = -1;
        for (let k = 0; k < 64; k++) {
          const c = nav.randomCell();
          if (c < 0) break;
          const d = other ? nav.center(c).distanceTo(other) : 0;
          if (d > bestD) {
            bestD = d;
            best = c;
          }
        }
        if (best >= 0) list.push(nav.center(best));
      }
      const anchor = list[0];
      for (let k = 0; list.length < size && anchor && k < 4000; k++) {
        const c = nav.randomCell();
        if (c < 0) break;
        const p = nav.center(c);
        if (p.distanceTo(anchor) < 10 && list.every((q) => q.distanceTo(p) > 1.2) && this.spawnFits(map, p)) list.push(p);
      }
    }
    const centre = (t: Team) => lists[t].reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(lists[t].length, 1));
    const out = { blue: [] as SpawnPoint[], red: [] as SpawnPoint[] };
    for (const t of TEAMS) {
      const target = centre(otherTeam(t));
      out[t] = lists[t].slice(0, size).map((p) => ({ position: p, yaw: Math.atan2(-(target.x - p.x), -(target.z - p.z)) }));
    }
    return out;
  }

  /** A standing capsule fits at this spawn (feet 0.1 m above it, as respawn places it). */
  private spawnFits(map: LoadedMap, pos: THREE.Vector3): boolean {
    const r = PLAYER_CONFIG.radius;
    const feet = pos.y + 0.1;
    const seg = new THREE.Line3(new THREE.Vector3(pos.x, feet + r + 0.05, pos.z), new THREE.Vector3(pos.x, feet + PLAYER_CONFIG.standHeight - r, pos.z));
    return !map.collision.capsuleOverlaps(seg, r - 0.02);
  }

  private teardownMode(): void {
    this.clearGrenades();
    this.director = null;
    this.bomb = null;
    this.bombFx.clear();
    this.teamHud.setBomb(null);
    this.trainingRange?.dispose();
    this.trainingRange = null;
    this.squad?.dispose();
    this.squad = null;
    this.match = null;
    this.teamMatch = null;
    this.closeBuyMenu(false, true);
    // Leaving the team match: back to the standard loadout of the other modes.
    if (this.playerSlotKeys) {
      this.playerSlotKeys = null;
      this.weapons?.setLoadout(DEFAULT_LOADOUT);
    }
    // Free-for-all and training: no teams, friendly fire rules do not apply.
    if (this.hitscan) this.hitscan.friendlyFire = true;
    if (this.combat) this.combat.team = undefined;
    if (this.weapons) this.weapons.team = undefined;
  }

  /**
   * 대결 포기 (pause menu, confirmed): the team match ends now as the
   * player's loss. Nothing more is simulated or paid: no round is played
   * or settled for it, live bombs / grenades / plant or defuse progress are
   * dropped (no timer, no explosion, no beep), bots get no further orders,
   * input is cleared and the mouse released, and the results show
   * "대결 포기 - 패배". Runs at most once per match; a new match
   * (다시 시작 / 메뉴 / any option change) starts from scratch.
   */
  forfeitMatch(): boolean {
    const tm = this.teamMatch;
    if (!tm || tm.over || !this.hasStarted) return false;
    if (!tm.forfeit(this.combat?.team === 'red' ? 'red' : 'blue')) return false;
    this.closeBuyMenu(false, true);
    this.clearGrenades();
    this.bomb = null;
    this.bombFx.clear();
    this.teamHud.setBomb(null);
    if (this.squad) TacticalDirector.clear(this.squad.bots);
    this.audio.stopGroup('foley');
    Object.assign(this.inputState, createInputState());
    this.input.clearLatches();
    this.scoped = false;
    this.hud.setScoped(false);
    this.teamHud.showResults(tm);
    // 대결 포기 pays nothing (EconomyRules), but the match id is closed so it can never be paid later.
    this.settleMatch('forfeit');
    this.input.release();
    return true;
  }

  /** Kill confirm sound: only kills the match credited to this player, each once (KillConfirm). */
  /** The player's hit marker + hit sound, merged per round: this game's own rounds (pellets), per frame. */
  readonly hitFeedback = new HitFeedback((head, kill, sound, delay) => this.showHit(head, kill, sound, delay));
  /** The same for a room member's rounds, as the host reports them (on arrival, real time). */
  readonly netHitFeedback = new HitFeedback((head, kill, sound, delay) => this.showHit(head, kill, sound, delay));
  private netHitTimer: number | null = null;
  private showHit(head: boolean, kill: boolean, sound: boolean, delay: number): void {
    this.hud.showHitMarker(head, kill);
    if (sound) this.weaponAudio.hitConfirm(head, delay);
  }
  readonly killConfirm = new KillConfirm(() => {
    this.audio.play('kill.confirm', { group: 'confirm', gain: 0.6, delay: 0.05 });
    this.hud.showKillNotice();
  });

  /**
   * Damage just applied (`amount` = health taken, after armour, capped at what was left), credited to
   * the attacker's personal record by the match's own rules. Only the match authority gets here: in a
   * room, the host applies all damage (a member's game shows the host's numbers).
   */
  private recordDamage(attacker: string, victim: string, amount: number): void {
    if (this.netClient) return;
    this.match?.recordDamage(attacker, victim, amount);
    this.teamMatch?.recordDamage(attacker, victim, amount);
  }

  /**
   * The player's combat record for what is being played: its own score line in a match (deathmatch or
   * team, alone or in a room), the dummies' record in training; null with no mode running.
   */
  combatStats(): CombatStats | null {
    if (this.match) return this.match.scores.get('local') ?? null;
    if (this.teamMatch) return this.teamMatch.scores.get('local') ?? null;
    return this.trainingRange ? this.trainingStats : null;
  }

  /** The match credited `killer` with killing `victim`: the player's kill confirm, or a room member's (sent by the host). */
  private onCreditedKill(killer: string, victim: string): void {
    if (killer === 'local') this.killConfirm.confirm(this.killKey(victim));
    else this.netHost?.creditKill(killer);
  }

  /**
   * The player's kill of `victim` just recorded, as a kill-confirm key: match, seat, its controller
   * generation (deaths restart when someone else takes the seat over) and its death count.
   */
  killKey(victim: string): string {
    const line = this.match?.scores.get(victim) ?? this.teamMatch?.scores.get(victim);
    return `${this.matchSerial}:${victim}:${line?.gen ?? 0}:${line?.deaths ?? 0}`;
  }

  /** A room member: the host credited this player with a kill. */
  netKill(id: string): void {
    this.killConfirm.confirm(`net:${id}`);
  }

  /** Kept out of the lobby picture: the first-person body, and the (frozen) bots, dummies and other players. */
  private lobbyHidden(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [this.body.object];
    if (this.squad) out.push(this.squad.group);
    if (this.trainingRange) out.push(this.trainingRange.group);
    if (this.netClient) out.push(this.netClient.puppets.group);
    return out;
  }

  /**
   * Results → 로비: a new match is set up behind the lobby (single player,
   * or the room's host); a room member stays in the room and waits for the
   * host's next match. Nothing is registered: only views change.
   */
  private resultsToLobby(): void {
    if (this.netClient) {
      this.matchHud.hideResults();
      this.teamHud.hideResults();
    } else this.restartMatch();
    this.input.release();
    this.hud.menu.showLobby();
  }

  /** New match on the same map: fresh scores, everyone respawned. */
  restartMatch(): void {
    if (!this.map) return;
    // A room member's match is the host's: it restarts when the host does.
    if (this.netClient) return;
    this.setupMode();
    this.beginMode();
    this.accumulator = 0;
  }

  /** Deathmatch spawn: a walkable spot far from the living bots. */
  private deathmatchSpawn(): SpawnPoint | undefined {
    const nav = this.nav;
    const map = this.map;
    if (!nav || !map) return undefined;
    const bots = this.squad?.bots.filter((b) => b.alive).map((b) => b.position) ?? [];
    let best: THREE.Vector3 | null = null;
    let bestScore = -Infinity;
    for (let k = 0; k < 32; k++) {
      const c = nav.randomCell();
      if (c < 0) break;
      const p = nav.center(c);
      let near = 60;
      for (const b of bots) near = Math.min(near, Math.hypot(b.x - p.x, b.z - p.z));
      if (near > bestScore) {
        bestScore = near;
        best = p;
      }
    }
    if (!best) return this.safeSpawn(map);
    const centre = map.playBounds.getCenter(new THREE.Vector3());
    return { position: best, yaw: Math.atan2(-(centre.x - best.x), -(centre.z - best.z)) };
  }

  /** Mode and match rules on the Play page (saved apart from the settings record). */
  private bindMatchOptions(): void {
    const ms = this.matchSettings;
    const save = () => saveMatchSettings({ ...ms, mode: this.mode });
    this.hud.menu.bindSelect(
      'mode',
      [
        { value: 'deathmatch', label: '봇 데스매치 (개인전)' },
        { value: 'team', label: '5대5 라운드전 (팀전)' },
        { value: 'training', label: '훈련장 (표적)' },
      ] as const,
      this.mode,
      (m) => {
        this.mode = m;
        save();
        this.restartMatch();
      },
    );
    this.hud.menu.bindSelect('bots', BOT_COUNT_OPTIONS.map((n) => ({ value: n, label: `${n}명` })), ms.bots, (n) => {
      ms.bots = n;
      save();
      this.restartMatch();
    });
    this.hud.menu.bindSelect('time-limit', TIME_LIMIT_OPTIONS.map((n) => ({ value: n, label: `${n / 60}분` })), ms.timeLimit, (n) => {
      ms.timeLimit = n;
      save();
      this.restartMatch();
    });
    this.hud.menu.bindSelect('kill-target', KILL_TARGET_OPTIONS.map((n) => ({ value: n, label: `${n}킬` })), ms.killTarget, (n) => {
      ms.killTarget = n;
      save();
      this.restartMatch();
    });
    this.hud.menu.bindSelect('rounds-to-win', ROUNDS_TO_WIN_OPTIONS.map((n) => ({ value: n, label: `${n}승` })), ms.roundsToWin, (n) => {
      ms.roundsToWin = n;
      save();
      this.restartMatch();
    });
    this.hud.menu.bindSelect('round-time', ROUND_TIME_OPTIONS.map((n) => ({ value: n, label: n % 60 ? `${n}초` : `${n / 60}분` })), ms.roundTime, (n) => {
      ms.roundTime = n;
      save();
      this.restartMatch();
    });
    this.hud.menu.bindSelect(
      'objective',
      [
        { value: 'bomb', label: 'C4 폭파 (공격 / 방어)' },
        { value: 'elimination', label: '전멸전' },
      ] as const,
      ms.objective,
      (v) => {
        ms.objective = v;
        save();
        this.restartMatch();
      },
    );
    this.hud.menu.bindSelect(
      'bot-look',
      [
        { value: 'procedural', label: '기본 (애니메이션)' },
        { value: 'agents', label: '요원 모델' },
      ] as const,
      ms.botLook,
      (look) => {
        ms.botLook = look;
        save();
        this.restartMatch();
      },
    );
    this.hud.menu.bindSelect(
      'bot-difficulty',
      [
        { value: 'easy', label: '쉬움' },
        { value: 'normal', label: '보통' },
        { value: 'hard', label: '어려움' },
      ] as const,
      ms.botDifficulty,
      (d) => {
        ms.botDifficulty = d;
        save();
        if (this.squad) for (const b of this.squad.bots) b.setDifficulty(d);
      },
    );
    this.hud.menu.setMatchOptionsVisible(this.mode === 'deathmatch');
    this.hud.menu.setTeamOptionsVisible(this.mode === 'team');
    this.hud.menu.setBotOptionsVisible(this.mode !== 'training');
  }

  /** The spawn point the player (re)spawns at; training targets are laid out in front of it. */
  private homeSpawn(map: LoadedMap): SpawnPoint | undefined {
    const spawns = map.attackSpawns.length ? map.attackSpawns : map.defenseSpawns;
    return spawns[Math.floor(spawns.length / 2)];
  }

  /**
   * The home spawn if the player fits there, else the first spawn point of the
   * current map whose standing capsule is free of the map geometry.
   */
  private safeSpawn(map: LoadedMap): SpawnPoint | undefined {
    const home = this.homeSpawn(map);
    const r = PLAYER_CONFIG.radius;
    const seg = new THREE.Line3();
    for (const s of [home, ...map.attackSpawns, ...map.defenseSpawns]) {
      if (!s) continue;
      const feet = s.position.y + 0.1;
      seg.start.set(s.position.x, feet + r + 0.05, s.position.z);
      seg.end.set(s.position.x, feet + PLAYER_CONFIG.standHeight - r, s.position.z);
      if (!map.collision.capsuleOverlaps(seg, r - 0.02)) return s;
    }
    return home;
  }

  /** Hit feedback for the local player: HUD flash + direction of the shot. */
  private onPlayerDamaged(e: PlayerDamageEvent): void {
    const p = this.player;
    if (!p) return;
    // Screen angle of where the shot came from: 0 = ahead, +PI/2 = right.
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const sx = -e.direction.x;
    const sz = -e.direction.z;
    const angle = Math.atan2(sx * -fz + sz * fx, sx * fx + sz * fz);
    this.hud.showDamage(e.amount, angle);
    // Phase 32: the eye flinches away from the hit too (the same reaction other players see on this body).
    if (!e.killed) this.cameraMotion.hurt(angle, e.amount);
    this.recordDamage(e.sourceId, 'local', e.taken);
    if (e.killed) {
      this.audio.stopGroup('foley');
      const credited = (this.match?.recordKill(e.sourceId, 'local', e.weaponId, e.zone === 'head') ?? false) || (this.teamMatch?.recordKill(e.sourceId, 'local', e.weaponId, e.zone === 'head') ?? false);
      if (credited) this.onCreditedKill(e.sourceId, 'local');
    }
  }

  /** `hiddenDelta`: frame time measured by the background ticker (the timer reports 0 while the page is hidden). */
  private frame(timestamp: number, hiddenDelta?: number): void {
    this.timer.update(timestamp);
    const rawFrameTime = hiddenDelta ?? this.timer.getDelta();
    const frameTime = Math.min(rawFrameTime, SIM_CONFIG.maxFrameTime);
    // Automatic quality: real frame times of drawn frames in play (not menus, a hidden tab or loading).
    if (this.autoQuality) this.measureQuality(rawFrameTime, hiddenDelta === undefined && !document.hidden && this.input.active && !!this.player && this.loop.cap === null);
    const player = this.player;
    if (!player) {
      // Between maps: keep the screen alive behind the loading panel.
      this.renderer.clear();
      return;
    }

    this.input.poll(this.inputState);
    // Gyro (touch, mobile aids): the phone's turn since the last frame, on top of the drag (dropped when not in use).
    const aids = this.mobileAids;
    const ts = this.touchSettings;
    this.gyro.take(
      this.inputState,
      ts.gyroSensitivity,
      aids && ts.gyro === 1 && !!this.input.touch?.active && !this.buyMenuOpen && (ts.gyroAdsOnly === 0 || this.inputState.aim),
    );
    if (this.buyMenuOpen) {
      // Buy menu: nothing reaches the game, including look / clicks that slipped in
      // around the moment the pointer lock was released.
      Object.assign(this.inputState, createInputState());
      this.input.clearLatches();
    }
    const combat = this.combat;
    if (combat && !combat.alive) {
      // Dead: the view stays where it fell; mouse movement is dropped.
      this.inputState.lookYaw = 0;
      this.inputState.lookPitch = 0;
    }
    this.updateGrenadeHand(!combat || combat.alive);
    // Scope (SR-01): right button held with the weapon ready, playing, alive; look slowed while zoomed.
    const held = this.weapons?.weapon;
    const scope = held?.def.scope;
    this.scoped =
      !this.heldGrenade &&
      !!scope &&
      !!held &&
      this.inputState.aim &&
      this.input.active &&
      !this.buyMenuOpen &&
      (!combat || combat.alive) &&
      held.status === 'ready' &&
      held.timeSinceShot >= held.fireInterval * 0.85;
    if (this.scoped && scope) {
      this.inputState.lookYaw *= scope.sensitivity;
      this.inputState.lookPitch *= scope.sensitivity;
    }
    const fov = this.scoped && scope ? scopedFov(CAMERA_CONFIG.fov, scope.zoom) : CAMERA_CONFIG.fov;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.hud.setScoped(this.scoped);
    // Online (Phase 28): the round trip to the relay and, for a member, how long since the host was last heard.
    const net = this.net;
    if (net) {
      const now = performance.now();
      net.ping(now);
      const last = this.netClient?.lastSnapAt ?? -1;
      this.hud.setNetStatus({ rtt: net.rtt, hostSilentMs: this.netClient && last >= 0 ? now - last : null });
    } else this.hud.setNetStatus(null);
    const touch = this.input.touch;
    if (touch) {
      // The ADS look speed (and aim smoothing) while scoped or aiming down sights.
      touch.zoomed = this.scoped || this.inputState.aim;
      const tm = this.teamMatch;
      touch.setContext({
        use: !!tm?.bombMode && !!this.bomb,
        utility: !!tm && (this.buyLoadout.grenades.flash > 0 || this.buyLoadout.grenades.smoke > 0),
        buy: !!tm?.buyOpen && !!this.combat?.alive,
      });
      // The reload button shows the ammo (low, empty, reloading): written only on a change.
      const hw = this.weapons?.weapon;
      if (hw) {
        const ws = this.touchWeapon;
        ws.magazine = hw.magazine;
        ws.magazineSize = hw.def.magazineSize;
        ws.reloading = hw.status === 'reloading';
        ws.progress = hw.reloadProgress;
        ws.gun = hw.usesAmmo;
        touch.setWeaponState(ws);
      }
    }
    // Mobile aids (touch only): a weak aim assist on the player's own look input, a smaller recoil kick.
    if (aids && ts.aimAssist > 0 && touch?.active && (!combat || combat.alive) && !this.buyMenuOpen && (this.inputState.lookYaw !== 0 || this.inputState.lookPitch !== 0))
      this.applyAimAssist(player);
    else this.assistLast.applied = false;
    if (this.weapons) this.weapons.recoilScale = aids ? recoilScaleFor(ts.recoilAssist) : 1;
    const lookYaw = this.inputState.lookYaw;
    const lookPitch = this.inputState.lookPitch;
    this.weapons?.onLookInput(lookPitch, lookYaw);
    player.applyLook(this.inputState);

    // The buy menu releases the mouse but the round clock keeps running behind it.
    // A multiplayer host runs the room's match even while its own player is in the menu.
    const playing = this.input.active || this.buyMenuOpen;
    if (playing || this.netHost) {
      const tick = 1 / SIM_CONFIG.tickRate;
      this.accumulator += frameTime;
      let ticks = 0;
      const command = this.weaponCommand();
      this.frameShotTick = -1;
      while (this.accumulator >= tick) {
        this.tickInFrame = ticks;
        ticks++;
        this.prevPos.copy(player.position);
        this.prevEyeHeight = player.eyeHeight;
        const alive = !combat || combat.alive;
        const tm = this.teamMatch;
        // Team match: frozen at the spawn before a round, no shooting unless the round is live.
        const frozen = tm?.phase === 'prep';
        const live = !tm || tm.phase === 'live';
        // A dead player still falls (gravity, collision) but neither moves nor shoots.
        player.step(alive && !frozen && playing ? this.inputState : this.deadInput, tick);
        if (this.heldGrenade) {
          // Grenade in hand: the weapon is put away (no fire, no reload); a fresh press throws once the round is live.
          if (alive) this.weapons?.step({ fire: false, reload: false }, tick);
          this.stepGrenadeHand(tick, alive && live && playing, command.fire);
        } else if (alive) {
          this.weapons?.step(live && playing ? command : { ...command, fire: false }, tick);
        }
        if (!this.heldGrenade) this.grenadeTriggerHeld = command.fire;
        this.grenades?.step(tick);
        this.flashBlind = Math.max(0, this.flashBlind - tick);
        combat?.step(tick);
        this.trainingRange?.step(tick);
        // A room member only plays its own character: the match runs on the host.
        if (this.netClient) {
          command.equipSlot = -1;
          command.equipLast = false;
          this.accumulator -= tick;
          continue;
        }
        if (this.match && !this.match.over) {
          this.squad?.step(tick, this.playerCombatant);
          this.match.update(tick);
        }
        if (tm && this.duelHeld()) {
          // 1대1 without its opponent (not joined yet / dropped): nothing moves on, its seat's AI does not fight.
          this.squad?.hold(tick);
          this.stepDuelWait(tick);
        } else if (tm && this.teamHeld()) {
          // A team room without bots and nobody on the other team: the match waits for players.
          this.squad?.hold(tick);
        } else if (tm) {
          if (tm.phase === 'live') {
            this.stepDirector(tick, tm);
            this.squad?.step(tick, this.playerCombatant);
          } else this.squad?.hold(tick);
          this.stepBomb(tick);
          if (tm.update(tick, this.teamAlive()) === 'round-start') this.startRound(true);
        }
        this.netHost?.afterTick();
        // Switch requests are one-shot: apply them on the first tick only.
        command.equipSlot = -1;
        command.equipLast = false;
        this.accumulator -= tick;
      }
      if (ticks > 0) this.input.clearLatches();
      // Team match: no respawn during a round (the next round brings everyone back).
      const fellOut = player.position.y < this.mapDef.killPlaneY && (!this.teamMatch || !!combat?.alive);
      // A room member is placed by the host (its spawn message).
      if (!this.netClient && ((combat?.respawnDue && !this.teamMatch) || fellOut)) this.respawn();
    }
    // Match over: freeze, release the mouse, show the results (a room member's match ends on the host).
    if (this.match?.over && !this.matchHud.resultsShown) {
      this.matchHud.setRestartEnabled(!this.netClient);
      this.matchHud.showResults(this.match);
      this.settleMatch('completed');
      this.input.release();
    }
    if (this.teamMatch?.over && !this.teamHud.resultsShown) {
      this.teamHud.setRestartEnabled(!this.netClient);
      this.teamHud.showResults(this.teamMatch);
      this.settleMatch(this.teamMatch.forfeitedBy ? 'forfeit' : 'completed');
      this.input.release();
    }
    this.netHost?.update(frameTime);
    this.netClient?.update(frameTime);
    this.updateBuyPhase();
    // 대결 포기: only in a team match still being played, once the player has started it (a room's: only its host).
    this.hud.menu.setForfeit(!!this.teamMatch && !this.teamMatch.over && this.hasStarted && !this.netClient);
    const dead = !!combat && !combat.alive;

    // Interpolate between the last two ticks for smooth motion at any refresh rate.
    const alpha = this.input.active ? this.accumulator * SIM_CONFIG.tickRate : 1;
    let eye = THREE.MathUtils.lerp(this.prevEyeHeight, player.eyeHeight, alpha);
    let roll = 0;
    if (dead) {
      // Death view: the camera slumps to the ground and tilts over 0.6 s.
      const k = THREE.MathUtils.smoothstep(combat!.deadTime, 0, 0.6);
      eye = THREE.MathUtils.lerp(eye, 0.35, k);
      roll = 0.35 * k;
    }
    this.camera.position.lerpVectors(this.prevPos, player.position, alpha);
    this.camera.position.y += eye;
    // Lean (Phase 30): the eye to the side (already kept off the wall) and the view rolled that way.
    if (!dead && player.lean !== 0) {
      this.camera.position.add(player.leanShift(_leanShift));
      roll -= player.lean * LEAN_CONFIG.roll;
    }
    if (dead || !this.input.active) {
      this.cameraMotion.reset();
    } else {
      // Steps, landings, breathing: position and roll only (pitch and yaw stay the aim).
      const m = this.cameraMotion;
      m.update(frameTime, {
        speed: Math.hypot(player.velocity.x, player.velocity.z),
        runSpeed: PLAYER_CONFIG.runSpeed,
        vy: player.velocity.y,
        grounded: player.grounded,
        crouching: player.crouching,
        aim: this.aimAmount(),
      });
      _camRight.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
      this.camera.position.addScaledVector(_camRight, m.x);
      this.camera.position.y += m.y;
      roll += m.roll;
      m.takeEvents(_motionEvents);
      if (_motionEvents.steps > 0) {
        // Own footsteps: a run is heard, a walk barely, crouching almost not at all.
        const speed01 = Math.hypot(player.velocity.x, player.velocity.z) / PLAYER_CONFIG.runSpeed;
        // Phase 32: on what the feet stand on (metal deck, boards, earth, concrete).
        this.weaponAudio.footstep(player.crouching ? 0.05 : speed01 > 0.8 ? 0.2 : 0.08, this.map?.collision.surfaceAt(player.position, _UP) ?? null);
      }
      if (_motionEvents.landing > 0) this.weaponAudio.landing(_motionEvents.landing);
    }
    this.camera.rotation.set(player.pitch, player.yaw, roll);
    this.updateSpace(frameTime);
    this.updateAllyMarkers();
    this.updateMinimap(frameTime);
    // Hands and weapon in the light of where the player stands (the map's own sky visibility).
    this.viewModel.setAmbient(this.skyGrid ? skyVisibilityAt(this.skyGrid, this.camera.position) : 1);
    if (dead && this.teamMatch) this.spectate(combat!.deadTime);
    this.body.object.visible = !dead;
    // Feet stay on the ground: the body is placed from the eye without the eye's own motion.
    this.updateBody(frameTime, eye + (dead ? 0 : this.cameraMotion.y));

    const w = this.weapons?.weapon;
    this.weaponAudio.update(w);
    // Effects detail follows the graphics level in use (automatic quality may lower it in play).
    this.impacts.detail = this.quality;
    // 프레임 안정 우선 (touch): the view model's flash without its smoke wisp.
    this.viewModel.setEffectsDetail(this.perfPriority ? 'low' : this.quality);
    this.impacts.update(frameTime, this.camera);
    this.blood.update(frameTime, this.camera);
    // Every character shows the weapon it holds (Phase 27). Host: the room members' weapons and skins on the
    // characters they play (checked by NetHost; AI seats: their own weapon, default look).
    if (this.squad) {
      const host = this.netHost;
      for (const b of this.squad.bots) {
        if (host) this.squad.setWeapon(b, host.weaponOf(b), shownAsset(host.skinOf(b)));
        else this.squad.setWeapon(b, b.weapons.weapon.def.id, undefined);
      }
    }
    this.squad?.updateVisuals(frameTime);
    this.fx.update(frameTime, this.camera);
    this.pigeons?.update(frameTime);
    this.grenadeFx.update(frameTime, this.grenades);
    if (this.bombFx.update(frameTime, this.bomb) && this.bomb) this.weaponAudio.world('c4.beep', this.bomb.position, 0.45, this.camera, 70);
    if (this.teamMatch) this.teamHud.setBomb(this.bombHud());
    this.hud.setCombatStats(this.hud.menu.lobbyShown ? null : this.combatStats());
    if (this.match) this.matchHud.update(this.match, this.scoreboardHeld && this.input.active);
    const dw = this.duelWait;
    this.teamHud.setWaiting(
      dw
        ? dw.kind === 'join'
          ? '상대를 기다리는 중 — 방 코드를 알려 주세요'
          : `${dw.name || '상대'} 연결 끊김 — 재접속 대기 ${Math.ceil(dw.left)}초`
        : this.teamWaitText(),
    );
    if (this.teamMatch) this.teamHud.update(this.teamMatch, this.teamAlive(), this.scoreboardHeld && this.input.active);
    this.viewModel.update(
      frameTime,
      {
        lookYaw,
        lookPitch,
        speed01: Math.hypot(player.velocity.x, player.velocity.z) / PLAYER_CONFIG.runSpeed,
        grounded: player.grounded,
        crouching: player.crouching,
        vy: player.velocity.y,
        aim: this.aimAmount(),
        stepPhase: this.cameraMotion.phase,
        lean: dead ? 0 : player.lean,
      },
      this.animState(w),
    );
    this.updateCasings(frameTime, dead);
    // Lit only while the first-person flash shows; off entirely below high quality.
    this.muzzleLight.visible = this.quality === 'high';
    this.muzzleLight.intensity = this.muzzleLight.visible ? this.muzzleLightPeak * this.viewModel.flash.brightness : 0;

    this.sky.follow(this.camera);
    // The lobby shows its own still picture (own camera, drawn only when it changed); the game camera is untouched.
    const lobby = this.hud.menu.lobbyShown;
    this.lobbyBackdrop.setShown(lobby);
    // A hidden tab (multiplayer host ticking in the background) draws nothing.
    if (lobby) {
      if (!document.hidden) this.lobbyBackdrop.render(this.renderer, (c) => this.sky.follow(c), this.lobbyHidden());
    } else if (!document.hidden) {
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      // No weapon in hand while dead; none while looking through the scope; the grenade instead of the weapon.
      if (!dead && this.heldGrenade) this.renderHandGrenade();
      else if (!dead && !this.scoped) this.viewModel.render(this.renderer);
    }
    // Flash: white screen, full until the last `fade` seconds; smoke: grey veil with the eye inside a cloud.
    this.hud.setFlash(this.flashBlind / GRENADE_CONFIG.flash.fade);
    this.hud.setSmoke(this.grenades ? this.grenades.densityAt(this.camera.position) * 0.85 : 0);
    const nades = this.buyLoadout.grenades;
    if (this.teamMatch) this.hud.setUtility(nades.flash, nades.smoke, this.heldGrenade);
    else this.hud.setUtility(0, 0, null);
    this.hud.setHealth(player.health);
    this.hud.setArmor(this.combat?.armor ?? 0);
    if (this.teamMatch) this.hud.setDeath(dead ? 0 : null, 1);
    else this.hud.setDeath(dead ? combat!.respawnIn : null, RESPAWN_DELAY);
    this.updateWeaponHud();
    this.hitFeedback.flush(timestamp / 1000);
    // Frame statistics from the real (unclamped) frame time, drawn frames only: a stall longer than the
    // simulation's clamp still shows in full as "max".
    if (hiddenDelta === undefined && !document.hidden) this.frameStats.add(rawFrameTime);
    this.updateStats(frameTime);
  }

  /**
   * Team match, dead player: after a moment the camera follows a living
   * teammate from just behind its shoulder (fire cycles teammates), so the
   * rest of the round can be watched. With no teammate left the death view stays.
   */
  private spectate(deadTime: number): void {
    const fire = this.inputState.fire;
    const pressed = fire && !this.spectateFireHeld;
    this.spectateFireHeld = fire;
    // Living teammates: the bots here, or (room member) the others as the host shows them.
    const allies: { name: string; position: THREE.Vector3; eyeHeight: number; yaw: number; pitch: number }[] = this.netClient
      ? [...this.netClient.puppets.all.values()]
          .filter((p) => p.alive && p.team === this.localTeam)
          .map((p) => ({ name: this.teamMatch?.name(p.id) ?? p.id, position: p.position, eyeHeight: p.height - 0.1, yaw: p.yaw, pitch: p.pitch }))
      : (this.squad?.bots ?? [])
          .filter((b) => b.alive && b.team === this.combat?.team)
          .map((b) => ({ name: b.name, position: b.controller.position, eyeHeight: b.controller.eyeHeight, yaw: b.controller.yaw, pitch: b.controller.pitch }));
    if (deadTime < SPECTATE_AFTER || allies.length === 0 || !this.map) {
      this.hud.setDeathNote(allies.length ? '사망 — 라운드가 끝나면 다시 시작합니다' : '사망 — 남은 아군 없음');
      return;
    }
    if (pressed) this.spectateIndex++;
    const b = allies[this.spectateIndex % allies.length];
    const c = b;
    _specEye.set(c.position.x, c.position.y + c.eyeHeight, c.position.z);
    // Back along the bot's view and a little up, stopping short of walls.
    _specDir.set(Math.sin(c.yaw) * Math.cos(c.pitch), 0.25, Math.cos(c.yaw) * Math.cos(c.pitch)).normalize();
    const hit = this.map.collision.raycast(_specEye, _specDir, 2.4);
    this.camera.position.copy(_specEye).addScaledVector(_specDir, hit === null ? 2.4 : Math.max(hit - 0.2, 0.1));
    this.camera.rotation.set(c.pitch * 0.6 - 0.12, c.yaw, 0);
    this.hud.setDeathNote(`관전 중: ${b.name} — 클릭으로 아군 전환`);
  }

  /** Poses the lower body from the interpolated camera (same smoothing as the view). */
  private updateBody(dt: number, eyeHeight: number): void {
    const player = this.player;
    if (!player) return;
    const s = this.bodyState;
    s.feet.set(this.camera.position.x, this.camera.position.y - eyeHeight, this.camera.position.z);
    // The feet stay where they stand while the upper body leans (Phase 30).
    if (player.lean !== 0) {
      player.leanShift(_leanShift);
      s.feet.sub(_leanShift);
    }
    s.yaw = player.yaw;
    s.eyeHeight = eyeHeight;
    s.velocity.copy(player.velocity);
    s.grounded = player.grounded;
    this.body.update(dt, s);
  }

  /**
   * Shows a weapon model in the first-person hands at its configured pose.
   * GLB models show their procedural fallback until the file has loaded.
   */
  private showWeaponModel(def: WeaponDefinition, holster = 0): void {
    const skin = this.weaponSkinAsset(def);
    // A knife item may be its own model (카람빗 / 버터플라이, Phase 27): the same file other players see.
    const spec = (def.category === 'melee' ? knifeViewSpec(skin) : undefined) ?? def.view;
    this.shownSpec = spec;
    this.shownDef = def;
    this.shownSkin = skin;
    const view = createWeaponView(spec);
    this.skins.dressWeapon(view, def.id, this.shownSkin);
    this.viewModel.setView(view, spec.pose, holster, def.category);
    loadWeaponView(spec)
      ?.then((view) => {
        if (this.shownSpec !== spec) return view.dispose();
        this.skins.dressWeapon(view, def.id, this.shownSkin);
        this.viewModel.setView(view, spec.pose, 0, def.category);
      })
      .catch((err) => console.warn('[weapon] could not load GLB model, keeping the placeholder', err));
  }

  /** Equipped skin asset of a weapon (the knife uses the knife slot); undefined = factory look. */
  private weaponSkinAsset(def: WeaponDefinition): string | undefined {
    if (!this.account) return undefined;
    const asset = LoadoutService.equipped(this.account, def.category === 'melee' ? 'knife' : 'weapon', def.id)?.assetId;
    return asset === 'default' ? undefined : asset;
  }

  /** HUD name of a weapon after its equipped skin (Phase 35); `finish` false leaves the finish out (slot strip). */
  private weaponName(def: WeaponDefinition, finish = true): string {
    if (!this.account) return def.displayName;
    const skin = LoadoutService.equipped(this.account, def.category === 'melee' ? 'knife' : 'weapon', def.id);
    const asset = skin?.assetId === 'default' ? undefined : skin?.assetId;
    return skinnedWeaponName(def.displayName, asset, finish ? skin?.name : undefined);
  }

  /** The account changed (loaded, bought, equipped, rewarded): menus and the player's looks follow. */
  private setAccount(a: AccountState): void {
    this.account = a;
    this.gridStore.update(a);
    const asset = (cat: 'gloves' | 'character') => LoadoutService.equipped(a, cat, PLAYER_TARGET)?.assetId;
    this.viewModel.setArmsLook(armsAppearance(asset('gloves'), asset('character')));
    this.body.applyLook(bodyAppearance(asset('character')));
    // Re-dress the weapon in hand only when its skin changed (no new view otherwise).
    if (this.shownDef && this.weaponSkinAsset(this.shownDef) !== this.shownSkin) this.showWeaponModel(this.shownDef);
    // The HUD names follow the equipped skins.
    this.updateWeaponHud();
    this.updateLoadoutHud();
    // In a room: the host hears the new loadout (a host shows its own from the next snapshot on).
    this.netClient?.sendLooks();
  }

  /**
   * Menu pictures of skins (weapon / knife: the skinned model; gloves /
   * character: hands and sleeve on the pistol). Rendered once, offscreen,
   * yielding between pictures, after the weapon files have loaded.
   */
  private async renderSkinPreviews(skins: readonly SkinDef[], onPreview: (skinId: string, url: string) => void): Promise<void> {
    await this.weaponModels;
    const list = skins.map((s) => ({ id: s.skinId, view: (s.category === 'knife' ? knifeViewSpec(s.assetId) : undefined) ?? (s.category === 'weapon' || s.category === 'knife' ? WEAPONS[s.targets[0]] : WEAPONS.pis01).view }));
    await renderWeaponThumbnails(this.renderer, this.viewModel.scene.environment, list, onPreview, (id, view) => {
      const s = findSkin(id);
      if (!s) return;
      if (s.category === 'weapon' || s.category === 'knife') {
        this.skins.dressWeapon(view, s.targets[0], s.assetId);
        return;
      }
      const arms = new FirstPersonArms(view.gripAnchor, view.supportAnchor, view.magazine, view.rightHand, view.armPose);
      arms.applyLook(armsAppearance(s.category === 'gloves' ? s.assetId : undefined, s.category === 'character' ? s.assetId : undefined));
      view.object.add(arms.object);
      return () => {
        arms.object.removeFromParent();
        arms.dispose();
      };
    });
  }

  /** A new match began (any mode): a fresh result id; training has none (no rewards there). */
  private beginMatchRecord(): void {
    this.matchSerial++;
    this.matchRecord =
      this.mode === 'training' ? null : { id: `${this.mode}-${Date.now().toString(36)}-${this.matchSerial}-${Math.random().toString(36).slice(2, 8)}`, mode: this.mode, settled: false };
  }

  /**
   * The match ended (results shown, or 대결 포기): hands its result to the
   * economy once. A match left before its end (restart, mode / map change)
   * is never handed in, so it pays nothing.
   */
  private settleMatch(outcome: 'completed' | 'forfeit'): void {
    const rec = this.matchRecord;
    if (!rec || rec.settled) return;
    rec.settled = true;
    const result = this.matchResult(rec, outcome);
    if (!result) return;
    this.recordPlatform(result);
    const hud = rec.mode === 'team' ? this.teamHud : this.matchHud;
    void this.economy
      .submitMatchResult(result)
      .then((r) => {
        const credits = r.ok ? (r.value?.credits ?? 0) : 0;
        hud.showReward(
          !r.ok
            ? `GRID 크레딧: ${errorMessage(r.error)}`
            : credits > 0
              ? `GRID 크레딧 +${credits} CR`
              : outcome === 'forfeit'
                ? 'GRID 크레딧: 대결 포기 — 보상 없음'
                : 'GRID 크레딧: 보상 없음 (1분 미만 경기)',
        );
      })
      .catch((err) => console.warn('[grid] match result not recorded', err));
  }

  private matchResult(rec: { id: string; mode: GameMode }, outcome: 'completed' | 'forfeit'): MatchResult | null {
    // The player's confirmed kills: its line's per-weapon count (kept by the match that credited them;
    // a room member's comes from the host). Only an older host's copy lacks it: then the feed is counted, as before.
    const playerKills = (feed: readonly KillEvent[], line: ScoreLine | undefined, legacy: boolean) => {
      if (!line) return {};
      if (!legacy) return { ...line.weaponKills };
      const kills: Record<string, number> = {};
      for (const k of feed) if (killBy(line, k)) kills[k.weaponId] = (kills[k.weaponId] ?? 0) + 1;
      return kills;
    };
    if (rec.mode === 'team' && this.teamMatch) {
      const tm = this.teamMatch;
      const team = (this.combat?.team ?? 'blue') as Team;
      return { matchId: rec.id, mode: 'team', outcome, won: tm.winner === team, kills: playerKills(tm.feed, tm.scores.get('local'), tm.legacyStats), roundWins: tm.history.filter((h) => h.winner === team).length, durationSeconds: tm.elapsed };
    }
    if (rec.mode === 'deathmatch' && this.match) {
      const m = this.match;
      return { matchId: rec.id, mode: 'deathmatch', outcome, won: m.playerWon, kills: playerKills(m.feed, m.scores.get('local'), m.legacyStats), roundWins: 0, durationSeconds: m.elapsed };
    }
    return null;
  }

  private shownSpec: WeaponViewSpec | null = null;
  private shownDef: WeaponDefinition | null = null;
  private shownSkin: string | undefined = undefined;
  /** Download of the loadout's weapon GLBs (settles even if one fails). */
  private weaponModels: Promise<void> = Promise.resolve();
  /** Download of the bot character GLBs (settles even if one fails). */
  private agentModels: Promise<void> = Promise.resolve();

  /** Translates this frame's player input into a device-independent weapon command. */
  private weaponCommand(): WeaponCommand {
    const i = this.inputState;
    let equipSlot = i.equipSlot;
    // Team match: 1 primary, 2 secondary, 3 knife, whatever was bought (a key with nothing behind it does nothing).
    if (equipSlot >= 0 && this.playerSlotKeys) equipSlot = this.playerSlotKeys.indexOf(equipSlot);
    if (equipSlot < 0 && i.equipCycle !== 0 && this.weapons) {
      const n = this.weapons.loadout.length;
      equipSlot = (this.weapons.slot + i.equipCycle + n) % n;
    }
    let fire = i.fire;
    // 단발 무기 연속 발사 (touch setting): the trigger is let go between rounds while the weapon is not
    // ready for the next one, so holding fires each round as soon as the weapon allows (its own rate;
    // the host checks every round as before).
    const w = this.weapons?.weapon;
    if (fire && this.input.touchMode && this.touchSettings.fireRepeat === 1 && w && w.def.fireMode === 'semi' && w.timeSinceShot < w.fireInterval) fire = false;
    return { fire, reload: i.reload, equipSlot, equipLast: i.equipLast, inspect: i.inspect };
  }

  /**
   * The minimap: built once per map from the map's collision; drawn MINIMAP_FPS times a second.
   * Teammates are shown (the team knows where it is). An enemy is shown only while the player
   * itself can see it right now — inside the view, within sight range, no wall and no smoke in
   * between (the same tests as seeing it on screen) — and then for MINIMAP_MEMORY seconds where it
   * was last seen, fading. Nothing else: not where the host or the server knows it to be.
   */
  private updateMinimap(dt: number): void {
    const map = this.map;
    const p = this.player;
    const show = !!map && !!p && !this.hud.menu.lobbyShown && (!!this.match || !!this.teamMatch || !!this.trainingRange || !!this.netClient);
    this.minimap.setVisible(show);
    if (!show || !map || !p) return;
    // Built with the map while it loads (prepareMinimap); here only if that was skipped.
    if (this.minimapMapId !== this.mapDef.id) this.prepareMinimap(map, this.mapDef.id);
    this.minimapSightClock -= dt;
    if (this.minimapSightClock <= 0) {
      this.minimapSightClock = MINIMAP_SIGHT_EVERY;
      this.minimapSight();
    }
    this.minimapClock -= dt;
    if (this.minimapClock > 0) return;
    this.minimapClock = 1 / MINIMAP_FPS;
    // Teammates (team modes): the team's own positions.
    let na = 0;
    const team = this.mode === 'team' ? this.localTeam : null;
    if (team) {
      if (this.netClient) {
        for (const q of this.netClient.puppets.all.values())
          if (q.alive && q.team === team && na < this.allyDots.length) {
            const d = this.allyDots[na++];
            d.x = q.position.x;
            d.z = q.position.z;
          }
      } else if (this.squad)
        for (const b of this.squad.bots)
          if (b.alive && b.team === team && na < this.allyDots.length) {
            const d = this.allyDots[na++];
            d.x = b.controller.position.x;
            d.z = b.controller.position.z;
          }
    }
    let ne = 0;
    const now = this.fxClock;
    for (const v of this.enemySeen.values()) {
      const age = now - v.at;
      if (age > MINIMAP_MEMORY || ne >= this.enemyDots.length) continue;
      const d = this.enemyDots[ne++];
      d.x = v.x;
      d.z = v.z;
      d.alpha = age < MINIMAP_SIGHT_EVERY * 1.5 ? 1 : Math.max(0.15, 1 - age / MINIMAP_MEMORY);
    }
    this.minimap.draw(p.position.x, p.position.z, p.yaw, this.allyDots, na, this.enemyDots, ne);
  }

  /** The minimap's layout of `map` (and the walkable grid it needs): once per map, during loading, not in play. */
  private prepareMinimap(map: LoadedMap, mapId: string): void {
    this.nav ??= new NavGrid(map);
    const layout = buildMinimapLayout(map, this.nav);
    console.info(`[minimap:${mapId}] ${layout.nx}×${layout.nz} cells in ${layout.buildMs.toFixed(0)} ms`);
    this.minimap.setLayout(layout);
    this.minimapMapId = mapId;
    this.enemySeen.clear();
  }

  /** Which enemies the player sees right now (view, range, walls, smoke), for the minimap. */
  private minimapSight(): void {
    const map = this.map;
    if (!map || !this.combat?.alive) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    _vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp);
    const eye = cam.position;
    const now = this.fxClock;
    const check = (id: string, x: number, y: number, z: number, h: number, alive: boolean) => {
      if (!alive) {
        this.enemySeen.delete(id);
        return;
      }
      for (const k of [0.75, 0.95]) {
        _chest.set(x, y + h * k, z);
        const dist = _chest.distanceTo(eye);
        if (dist > MINIMAP_SIGHT_RANGE || !_frustum.containsPoint(_chest)) continue;
        _rayDir.copy(_chest).sub(eye).normalize();
        const wall = map.collision.raycast(eye, _rayDir, dist);
        if (wall !== null && wall < dist - 0.2) continue;
        if (this.grenades?.sightBlocked(eye, _chest)) continue;
        const seen = this.enemySeen.get(id);
        if (seen) {
          seen.x = x;
          seen.z = z;
          seen.at = now;
        } else this.enemySeen.set(id, { x, z, at: now });
        return;
      }
    };
    const team = this.mode === 'team' || this.mode === 'duel' ? this.localTeam : null;
    if (this.netClient) {
      for (const q of this.netClient.puppets.all.values()) if (!team || q.team !== team) check(q.id, q.position.x, q.position.y, q.position.z, q.height, q.alive);
    } else if (this.squad) {
      for (const b of this.squad.bots) {
        if (team && b.team === team) continue;
        const c = b.controller.position;
        check(b.id, c.x, c.y, c.z, 1.8, b.alive);
      }
    }
  }

  /** Teammates' feet (alive, not the player) for their markers; nothing outside team matches. */
  private updateAllyMarkers(): void {
    const feet = this.allyFeet;
    feet.length = 0;
    if (this.teamMatch && this.mode === 'team') {
      const team = this.localTeam;
      if (this.netClient) {
        for (const p of this.netClient.puppets.all.values()) if (p.alive && p.team === team) feet.push(p.position);
      } else if (this.squad) {
        for (const b of this.squad.bots) if (b.alive && b.team === team) feet.push(b.controller.position);
      }
    }
    this.allyMarkers.update(this.camera, feet, TEAM_MARKER_COLOR[team(this.localTeam)]);
  }

  /** Indoors or out, for the reverb: a few rays from the eye, four times a second. */
  private updateSpace(dt: number): void {
    this.spaceTimer -= dt;
    if (this.spaceTimer > 0 || !this.map) return;
    this.spaceTimer = 0.25;
    _spaceFrom.copy(this.camera.position);
    const roof = this.map.collision.raycast(_spaceFrom, SPACE_RAYS[0], 12) !== null;
    let walls = 0;
    for (let i = 1; i < SPACE_RAYS.length; i++) if (this.map.collision.raycast(_spaceFrom, SPACE_RAYS[i], 9) !== null) walls++;
    // A roof overhead is what makes a room; walls around without one (an alley) only a little.
    this.audio.setSpace(roof ? 0.55 + walls * 0.1125 : walls * 0.08);
  }

  /** A round that hit the map: hole, dust, sparks or chips by what the surface is made of. */
  private worldImpact(point: THREE.Vector3, normal: THREE.Vector3): void {
    this.impacts.spawn(point, normal, this.map?.collision.surfaceAt(point, normal) ?? null);
  }

  /** Throws the player's spent cases that are due (from the port where it is now) and moves every case. */
  private updateCasings(dt: number, dead: boolean): void {
    this.fxClock += dt;
    this.casings.enabled = this.quality !== 'low' && !this.perfPriority;
    const p = this.player;
    while (this.pendingCases.length && this.pendingCases[0].at <= this.fxClock) {
      const c = this.pendingCases.shift()!;
      // Only from the weapon still in hand (switched away or down: that round's case is gone with it).
      if (dead || !p || this.shownDef !== c.def || this.heldGrenade) continue;
      const side = this.viewModel.ejectInWorld(this.camera, _casePort);
      if (side === null) continue;
      const kind = c.def.category as Exclude<WeaponCategory, 'melee'>;
      const e = EJECT[kind];
      _caseRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
      _caseUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      _caseBack.set(0, 0, 1).applyQuaternion(this.camera.quaternion);
      _caseVel
        .copy(p.velocity)
        .addScaledVector(_caseRight, side * (e.side + Math.random() * 0.5))
        .addScaledVector(_caseUp, e.up + Math.random() * 0.4)
        .addScaledVector(_caseBack, e.back);
      this.casings.eject(kind, _casePort, _caseVel);
    }
    this.casings.update(dt);
  }

  private animState(w: Weapon | undefined): WeaponAnimState {
    if (!w) return { category: 'rifle', equip: 1, reload: null, sinceShot: Infinity, fireInterval: 1, inspect: null };
    return {
      category: w.def.category,
      equip: w.equipProgress,
      reload: w.status === 'reloading' ? w.reloadProgress : null,
      sinceShot: w.timeSinceShot,
      fireInterval: w.fireInterval,
      inspect: this.weapons?.inspectProgress ?? null,
      empty: w.usesAmmo && w.magazine === 0,
      action: w.def.action,
      motion: w.def.view.motion,
    };
  }

  /** Grenades for a map: who a flash reaches (the player and the bots, alive), and their sounds / effects. */
  private createGrenades(map: LoadedMap): GrenadeSystem {
    const g = new GrenadeSystem(map.collision);
    g.flashTargets = () => {
      const out: FlashObserver[] = [];
      const p = this.player;
      if (p && this.combat?.alive) {
        out.push({
          id: 'local',
          eye: new THREE.Vector3(p.position.x, p.position.y + p.eyeHeight, p.position.z),
          view: viewDir(p.yaw, p.pitch, new THREE.Vector3()),
          blind: (t) => (this.flashBlind = Math.max(this.flashBlind, t)),
        });
      }
      for (const b of this.squad?.bots ?? []) {
        if (!b.alive) continue;
        const c = b.controller;
        out.push({
          id: b.id,
          eye: new THREE.Vector3(c.position.x, c.position.y + c.eyeHeight, c.position.z),
          view: viewDir(c.yaw, c.pitch, new THREE.Vector3()),
          blind: (t) => b.blind(t),
        });
      }
      return out;
    };
    g.events = {
      onBounce: (n, speed) => this.weaponAudio.world('grenade.bounce', n.position, Math.min(speed / 8, 1) * 0.6, this.camera, 60),
      onFlash: (n) => {
        this.grenadeFx.flash(n.position);
        this.weaponAudio.world('flash.bang', n.position, 1, this.camera, 200);
      },
      onSmoke: (n) => this.weaponAudio.world('smoke.pop', n.position, 0.8, this.camera, 120),
    };
    return g;
  }

  /** Round change / new match: no grenade, cloud or blindness carries over. */
  private clearGrenades(): void {
    this.grenades?.clear();
    this.grenadeFx.clear();
    this.flashBlind = 0;
    this.putGrenadeAway(false);
  }

  /**
   * Per frame: the utility key takes out a grenade (FLASH-01 first, then
   * SMOKE-01 on the next press), a weapon key / Q / the wheel puts it away,
   * and it goes when there is none left or the player is dead.
   */
  private updateGrenadeHand(alive: boolean): void {
    const i = this.inputState;
    const nades = this.buyLoadout.grenades;
    if (!this.teamMatch || !alive) {
      this.putGrenadeAway(false);
      return;
    }
    if (this.heldGrenade && (i.equipSlot >= 0 || i.equipLast || i.equipCycle !== 0)) {
      // The weapon key itself draws (or keeps) the weapon; just stop holding the grenade.
      this.putGrenadeAway(true);
    }
    if (i.utility) {
      const order: GrenadeKind[] = this.heldGrenade === 'flash' ? ['smoke', 'flash'] : ['flash', 'smoke'];
      const next = order.find((k) => nades[k] > 0) ?? null;
      if (next && next !== this.heldGrenade) {
        this.heldGrenade = next;
        this.grenadeDraw = GRENADE_CONFIG.drawTime;
        this.grenadeTriggerHeld = true;
        this.weaponAudio.local('grenade.pin', 0.6);
      }
    }
    if (this.heldGrenade && nades[this.heldGrenade] <= 0) this.putGrenadeAway(true);
  }

  /** One tick with a grenade in hand: drawing, then a fresh trigger press throws it (live round only). */
  private stepGrenadeHand(tick: number, canThrow: boolean, fire: boolean): void {
    const kind = this.heldGrenade;
    const p = this.player;
    this.grenadeDraw = Math.max(0, this.grenadeDraw - tick);
    const pressed = fire && !this.grenadeTriggerHeld;
    this.grenadeTriggerHeld = fire;
    if (!kind || !p || !this.grenades || !pressed || !canThrow || this.grenadeDraw > 0) return;
    if (!this.buyLoadout.useGrenade(kind)) return;
    _throwEye.set(p.position.x, p.position.y + p.eyeHeight, p.position.z);
    viewDir(p.yaw, p.pitch, _throwDir);
    this.grenades.throw(kind, 'local', _throwEye, _throwDir, p.velocity);
    this.netHost?.broadcastThrow('local', kind, _throwEye, _throwDir, p.velocity);
    this.netClient?.throwGrenade(kind, _throwEye, _throwDir, p.velocity);
    // Back to the weapon after a throw.
    this.putGrenadeAway(true);
  }

  /** Stops holding a grenade; `redraw`: the weapon comes back up with its draw. */
  private putGrenadeAway(redraw: boolean): void {
    if (!this.heldGrenade) return;
    this.heldGrenade = null;
    this.grenadeDraw = 0;
    if (redraw) this.weapons?.redraw();
  }

  /** The grenade in the right hand, rising into view while drawn. */
  private renderHandGrenade(): void {
    const k = 1 - this.grenadeDraw / GRENADE_CONFIG.drawTime;
    const m = this.handGrenade;
    m.position.set(0.16, -0.15 - (1 - k) * 0.18, -0.4);
    m.rotation.set(0.25, 0.3, -0.15);
    (m.material as THREE.MeshStandardMaterial).color.setHex(this.heldGrenade === 'smoke' ? 0x7d8a70 : 0x9aa3ad);
    this.renderer.clearDepth();
    this.renderer.render(this.handScene, this.viewModel.camera);
  }

  /** Dev aid: `game.debugShots = true` in the console logs every shot result. */
  debugShots = false;

  private updateWeaponHud(): void {
    const w = this.weapons?.weapon;
    if (!w) return;
    if (this.heldGrenade) {
      this.hud.setWeapon(GRENADE_NAMES[this.heldGrenade], null, 0, 0, null);
      return;
    }
    this.hud.setWeapon(
      this.weaponName(w.def),
      w.usesAmmo ? w.magazine : null,
      w.def.magazineSize,
      w.reserve,
      w.status === 'reloading' ? w.reloadProgress : null,
    );
  }

  private measureQuality(dt: number, measuring: boolean): void {
    const aq = this.autoQuality!;
    // Phase 28: a phone still too slow at the lowest level gets one step more (fewer pixels, this session only).
    aq.belowLow = this.input.touchMode && this.thermalScale > 0.8;
    const d = aq.frame(dt, measuring);
    if (!d) return;
    if (d.kind === 'lower') {
      this.applyQuality(d.level);
      saveAutoState(aq.state);
    } else if (d.kind === 'floor') {
      this.thermalScale = 0.8;
      this.applyQuality(this.qualityLevel);
    } else saveAutoState(d.state);
  }

  /**
   * A lower level during play, without reloading: pixel ratio, shadows and shadow map size (the
   * preset's other parts, antialiasing and surface shading, are fixed until the next load).
   */
  /** Device pixels per CSS pixel for a quality level's cap, times the chosen render scale. */
  private pixelRatio(cap: number): number {
    return Math.min(window.devicePixelRatio, cap) * this.renderScale * this.powerScale;
  }

  /** Session-only pixel scale for a hot / slow phone (auto quality below low) and the battery saver. */
  private thermalScale = 1;
  private get powerScale(): number {
    return this.thermalScale * (this.powerSaving ? 0.75 : 1);
  }

  private applyQuality(level: QualityLevel): void {
    this.qualityLevel = level;
    const preset = QUALITY_PRESETS[level];
    CHARACTER_VIEW.nearRange = CHARACTER_NEAR_RANGE[level];
    this.renderer.setPixelRatio(this.pixelRatio(preset.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const shadow = this.sun.shadow;
    if (this.renderer.shadowMap.enabled !== preset.shadows) {
      this.renderer.shadowMap.enabled = preset.shadows;
      this.sun.castShadow = preset.shadows;
      // Shadow lookups are compiled into the shaders: rebuild them.
      for (const scene of [this.scene, this.viewModel.scene])
        scene.traverse((o) => {
          const m = (o as THREE.Mesh).material;
          if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
        });
    }
    if (shadow.mapSize.x !== preset.shadowMapSize) {
      shadow.mapSize.setScalar(preset.shadowMapSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  private updateStats(dt: number): void {
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime < 0.5) return;
    this.fps = this.fpsFrames / this.fpsTime;
    this.fpsFrames = 0;
    this.fpsTime = 0;
    if (!this.hud.statsVisible || !this.player) return;
    const p = this.player;
    const info = this.renderer.info.render;
    this.gpuName ??= webglRenderer(this.renderer.getContext());
    const fs = this.frameStats.summary();
    const timing = fs
      ? `1% low ${fs.low1Fps.toFixed(0)} fps  ·  frame ${fs.avgMs.toFixed(1)} ms avg / ${fs.p99Ms.toFixed(1)} p99 / ${fs.maxMs.toFixed(1)} max (${fs.frames} frames)\n`
      : '';
    this.hud.setStats(
      `${this.fps.toFixed(0)} fps (limit ${this.loop.frameLimit})  ·  ${info.calls} draws  ·  ${(info.triangles / 1000).toFixed(0)}k tris  ·  ${this.quality}${this.autoQuality ? ' (auto)' : ''}  ·  ${this.mapDef.id}\n` +
        timing +
        `GPU ${this.gpuName}${isSoftwareRenderer(this.gpuName) ? '  (SOFTWARE — not a real GPU · GPU 성능 측정 불가)' : ''}  ·  ${this.renderer.domElement.width}×${this.renderer.domElement.height}\n` +
        `pos ${p.position.x.toFixed(2)} ${p.position.y.toFixed(2)} ${p.position.z.toFixed(2)}  ` +
        `spd ${Math.hypot(p.velocity.x, p.velocity.z).toFixed(2)}  ${p.grounded ? 'ground' : 'air'}${p.crouching ? ' crouch' : ''}` +
        (this.lastHit ? `\nlast hit ${this.lastHit}` : ''),
    );
  }

  private fitShadowToMap(bounds: THREE.Box3): void {
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const half = Math.max(size.x, size.z) * 0.6;
    const dir = this.sun.position.clone().normalize();
    this.sun.target.position.copy(center);
    // Far enough back that tall buildings sit inside the shadow camera.
    const back = Math.max(size.y, 40) + 60;
    this.sun.position.copy(center).addScaledVector(dir, back);
    const cam = this.sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 1;
    cam.far = back * 2 + half;
    cam.updateProjectionMatrix();
    this.sun.target.updateMatrixWorld();
  }

  /**
   * PC ↔ touch controls, now (조작 방식 changed, or auto mode saw the other kind of input). Playing
   * stops and everything held is let go; the HUD follows the `touch` class.
   */
  applyTouchMode(on: boolean): void {
    if (on === this.input.touchMode) {
      this.showInputModeInfo();
      return;
    }
    if (this.layoutEditor?.open) this.layoutEditor.close(false);
    this.input.setTouchMode(on, this.touchSettings);
    if (this.input.touch) this.input.touch.layout = this.touchLayout;
    this.input.touch?.applySettings(this.touchSettings);
    this.inputState.fire = this.inputState.aim = false;
    document.documentElement.classList.toggle('touch', on);
    this.showInputModeInfo();
    this.onPlatformChange?.();
  }

  /** The platform this player plays on (Phase 28 crossplay): the controls in use, touch = mobile. */
  get platform(): Platform {
    return this.input.touchMode ? 'mobile' : 'pc';
  }

  /** Set by the multiplayer panel: the controls changed between PC and touch. */
  onPlatformChange: (() => void) | null = null;

  /**
   * 버튼 배치 편집: the menu steps aside, the touch controls show where they are (with the HUD behind,
   * as in play) and take no input; the editor's handles move them. 저장 keeps the layout.
   */
  openLayoutEditor(): void {
    const t = this.input.touch;
    if (!t || this.layoutEditor.open) return;
    this.input.release();
    document.documentElement.classList.add('tl-editing');
    const hud = this.hud.root;
    const wasPlaying = hud.classList.contains('playing');
    hud.classList.add('playing');
    t.setEditing(true);
    this.layoutEditor.show(
      t,
      this.touchLayout,
      this.touchSettings.opacity,
      {
        onSave: (l, { minimal }) => {
          this.touchLayout = l;
          saveTouchLayout(l);
          t.applyLayout(l);
          this.hud.menu.setTouchLayoutState(!!l);
          // The minimal HUD chosen in the editor is a touch setting (kept with the others).
          this.touchSettings.minimalHud = minimal ? 1 : 0;
          saveTouchSettings(this.touchSettings);
          this.applyTouchConveniences();
          this.refreshTouchPage?.();
        },
        onPreviewMinimal: (on) => document.documentElement.classList.toggle('tc-minimal', on),
        onClose: () => {
          t.setEditing(false);
          hud.classList.toggle('playing', wasPlaying);
          document.documentElement.classList.remove('tl-editing');
        },
      },
      this.touchSettings.minimalHud === 1,
    );
  }

  /** The key that plants / defuses the C4, as the hints name it (Phase 30: F by default; the player's own key). */
  private get useKeyLabel(): string {
    return keyLabel(this.input.bindings.use);
  }

  /** Touch conveniences that show on the HUD (minimap size, ammo emphasis) follow the settings. */
  private applyTouchConveniences(): void {
    const t = this.touchSettings;
    const root = document.documentElement.classList;
    root.toggle('tc-map-large', t.minimapLarge === 1);
    root.toggle('tc-ammo-big', t.ammoEmphasis === 1);
    // Phase 29: the minimal HUD (touch only: the CSS applies under html.touch).
    root.toggle('tc-minimal', t.minimalHud === 1);
  }

  /**
   * How steadied the view is: 1 through a scope; aiming down sights with any other gun (right mouse /
   * the 조준 button) 0.6, a clear step from firing from the hip. Presentation only (sway, bob, the view
   * model's kick): the round goes where it did.
   */
  private aimAmount(): number {
    if (this.scoped) return 1;
    const w = this.weapons?.weapon;
    return this.inputState.aim && this.input.active && w && w.def.category !== 'melee' && !w.def.scope ? 0.6 : 0;
  }

  /** 프레임 안정 우선 (touch setting): decorative effects off while the touch controls are in use. */
  private get perfPriority(): boolean {
    return this.input.touchMode && (this.touchSettings.perfPriority === 1 || this.powerSaving);
  }

  // --- Phase 28 mobile aids, power and platform ---------------------------------------------------

  /**
   * The touch-only aids (aim assist, recoil assist, gyro) apply: touch controls, and in a room only when
   * this player entered it as a mobile player (a PC-only room never gets them, whatever the controls now).
   */
  get mobileAids(): boolean {
    return this.input.touchMode && (!this.net || this.net.platform === 'mobile');
  }

  readonly gyro = new GyroAim();
  /** The weapon state the reload button shows (one object, filled per frame). */
  private readonly touchWeapon = { magazine: 0, magazineSize: 0, reloading: false, progress: 0, gun: true };
  /** Battery low and not charging (where the browser tells: navigator.getBattery). */
  private batteryLow = false;
  /** Visible enemies' aim points for the aim assist (filled per frame, never reallocated). */
  private readonly assistPoints: AimCandidate[] = Array.from({ length: ASSIST_MAX_POINTS }, () => ({ yaw: 0, pitch: 0, distance: 0 }));
  /** Aim assist this frame (tests): candidates checked, and whether the look was changed. */
  readonly assistLast = { candidates: 0, applied: false };
  /** Refreshes the touch settings page from the record (after the game changed a value itself). */
  private refreshTouchPage: (() => void) | null = null;

  /** The battery saver is on: by choice, or by itself on a low battery (touch controls only). */
  get powerSaving(): boolean {
    // Also read while the renderer is made, before the input and settings exist (then: not saving).
    const t = this.touchSettings;
    if (!t || !this.input?.touchMode) return false;
    return t.batterySaver === 1 || (t.autoSaver === 1 && this.batteryLow);
  }

  /** 30 FPS and fewer pixels while saving power; the player's own frame limit is kept as it is. */
  private applyPower(): void {
    const saving = this.powerSaving;
    this.loop.setPowerCap(saving ? 30 : null);
    if (this.player) this.applyQuality(this.qualityLevel);
  }

  /** Battery level / charging, where the browser has the Battery API (Chrome on Android; not Safari). */
  private watchBattery(): void {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean; addEventListener(t: string, f: () => void): void }> };
    if (typeof nav.getBattery !== 'function') return;
    void nav
      .getBattery()
      .then((b) => {
        const update = () => {
          const low = !b.charging && b.level <= 0.2;
          if (low === this.batteryLow) return;
          this.batteryLow = low;
          this.applyPower();
          if (low && this.touchSettings.autoSaver === 1 && this.input.touchMode) this.hud.showToast('배터리가 적어 배터리 절약을 켰습니다 (30 FPS).');
        };
        b.addEventListener('levelchange', update);
        b.addEventListener('chargingchange', update);
        update();
      })
      .catch(() => {});
  }

  /** Gyro on (from a tap: the settings switch or 플레이), with the result on the settings page. */
  private enableGyro(): void {
    void this.gyro.enable((s) => this.showGyroStatus(s));
  }

  private showGyroStatus(s: GyroStatus = this.gyro.status): void {
    const text: Record<GyroStatus, string> = {
      off: GyroAim.available() ? '꺼짐' : '이 브라우저에는 자이로 센서 기능이 없습니다 — 터치 조작으로 진행합니다.',
      checking: '센서 확인 중…',
      on: '작동 중 — 휴대폰을 돌리면 시점이 돕니다.',
      unsupported: '이 기기·브라우저에서 자이로 센서를 받을 수 없습니다 — 터치 조작으로 진행합니다.',
      denied: '센서 사용이 허용되지 않았습니다 — 터치 조작으로 진행합니다. (다시 켜면 다시 묻습니다)',
    };
    this.hud.menu.setGyroStatus(text[s]);
    // No sensor: the switch goes back off by itself (the touch controls carry on as before).
    if ((s === 'unsupported' || s === 'denied') && this.touchSettings.gyro === 1) {
      this.touchSettings.gyro = 0;
      saveTouchSettings(this.touchSettings);
      this.refreshTouchPage?.();
    }
  }

  /**
   * Weak aim assist on this frame's look input (touch only, see AimAssist.ts): the enemies the player
   * sees now (in view, in range, no wall or smoke between), their chest and head as seen from the eye.
   */
  private applyAimAssist(player: PlayerController): void {
    const map = this.map;
    const last = this.assistLast;
    last.candidates = 0;
    last.applied = false;
    if (!map) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    _vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp);
    this.assistCount = 0;
    const team = this.mode === 'team' || this.mode === 'duel' ? this.localTeam : null;
    if (this.netClient) {
      this.assistFrame.map = map;
      this.assistFrame.player = player;
      this.assistFrame.team = team;
      this.netClient.puppets.all.forEach(this.assistPuppet);
    } else if (this.squad) {
      for (const b of this.squad.bots) {
        if (!b.alive || b.benched || (team && b.team === team)) continue;
        const c = b.controller.position;
        this.assistConsider(map, player, c.x, c.y, c.z, 1.8);
      }
    }
    if (this.trainingRange) for (const t of this.trainingRange.targets) if (t.alive) this.assistConsider(map, player, t.object.position.x, t.object.position.y, t.object.position.z, 1.8);
    const n = this.assistCount;
    last.candidates = n;
    if (n === 0) return;
    _assistIn.yaw = this.inputState.lookYaw;
    _assistIn.pitch = this.inputState.lookPitch;
    assistLook(_assistIn, this.assistPoints, n, this.touchSettings.aimAssist, _assistOut);
    last.applied = _assistOut.yaw !== _assistIn.yaw || _assistOut.pitch !== _assistIn.pitch;
    this.inputState.lookYaw = _assistOut.yaw;
    this.inputState.lookPitch = _assistOut.pitch;
  }

  /** Aim points filled this frame (into the preallocated `assistPoints`). */
  private assistCount = 0;
  /** This frame's context for `assistPuppet` (one callback made once: nothing allocated per frame). */
  private readonly assistFrame: { map: NonNullable<Game['map']> | null; player: PlayerController | null; team: Team | null } = { map: null, player: null, team: null };
  private readonly assistPuppet = (q: Puppet): void => {
    const f = this.assistFrame;
    if (!f.map || !f.player || !q.alive || (f.team && q.team === f.team)) return;
    this.assistConsider(f.map, f.player, q.position.x, q.position.y, q.position.z, q.height);
  };

  /** One enemy (feet at x, y, z, `h` tall): its aim points that the player can see now become candidates. */
  private assistConsider(map: NonNullable<Game['map']>, player: PlayerController, x: number, y: number, z: number, h: number): void {
    const eye = this.camera.position;
    for (const k of ASSIST_HEIGHTS) {
      if (this.assistCount >= ASSIST_MAX_POINTS) return;
      _chest.set(x, y + h * k, z);
      const dist = _chest.distanceTo(eye);
      if (dist > AIM_ASSIST.range || dist < 0.3 || !_frustum.containsPoint(_chest)) continue;
      _rayDir.copy(_chest).sub(eye).normalize();
      const wall = map.collision.raycast(eye, _rayDir, dist);
      if (wall !== null && wall < dist - 0.2) continue;
      if (this.grenades?.sightBlocked(eye, _chest)) continue;
      const c = this.assistPoints[this.assistCount++];
      const dx = _chest.x - eye.x;
      const dy = _chest.y - eye.y;
      const dz = _chest.z - eye.z;
      c.yaw = wrapAngle(Math.atan2(-dx, -dz) - player.yaw);
      c.pitch = Math.atan2(dy, Math.hypot(dx, dz)) - player.pitch;
      c.distance = dist;
    }
  }

  /** A finished match on this platform, for the per-platform record (this browser only). */
  private recordPlatform(result: MatchResult): void {
    if (result.outcome !== 'completed' || (result.mode !== 'deathmatch' && result.mode !== 'team')) return;
    const line = (result.mode === 'team' ? this.teamMatch?.scores : this.match?.scores)?.get('local');
    const kills = Object.values(result.kills).reduce((a, b) => a + b, 0);
    const s = recordPlatformMatch(this.net?.platform ?? this.platform, result.mode, { won: result.won, kills, deaths: line?.deaths ?? 0, seconds: result.durationSeconds });
    this.hud.menu.setPlatformStats(describePlatformStats(s));
  }

  private showInputModeInfo(): void {
    const using = this.input.touchMode ? '터치 조작' : '키보드·마우스';
    const forced = urlTouchOverride() !== null ? ' (링크로 고정)' : '';
    this.hud.menu.setInputModeInfo(this.inputModeSetting === 'auto' ? `감지: ${this.deviceInfo.reason} → ${using}${forced}` : `직접 선택 → ${using}${forced} (감지: ${this.deviceInfo.reason})`);
  }

  private onLockChange(locked: boolean): void {
    if (locked && this.buyMenuOpen) {
      // Captured again some other way: the buy menu is done.
      this.buyMenuOpen = false;
      this.buyMenu.hide();
    }
    // Releasing the mouse for the buy menu is not a pause.
    this.hud.setPaused(!locked && !this.buyMenuOpen);
    if (locked) {
      this.accumulator = 0;
      // Gyro chosen earlier (a stored setting): asked for now, from the 플레이 tap (iOS needs a tap to ask).
      if (this.input.touchMode && this.touchSettings.gyro === 1 && this.gyro.status === 'off') this.enableGyro();
      if (!this.hasStarted) {
        this.hasStarted = true;
        this.hud.setResumeMode(true);
      }
    } else if (this.player && !this.buyMenuOpen) {
      this.hud.setReady('일시정지됨');
    }
  }

  // --- Team match buy phase ------------------------------------------------------

  /**
   * Buys a catalog item for the player. Only in the prep phase of a team
   * match, while alive; money and gear change together or not at all, and
   * the result is issued to the real weapon system at once.
   */
  buy(id: string): BuyResult {
    const tm = this.teamMatch;
    const eco = tm?.economy;
    if (!tm || !eco || !tm.buyOpen || !this.combat?.alive) {
      const r: BuyResult = { ok: false, item: null, reason: 'phase', message: '지금은 구매할 수 없습니다 (작전 준비 중에만 가능)', spent: 0 };
      this.buyMenu.feedback(r.message, false);
      return r;
    }
    if (this.netClient) {
      // The host buys (its money, its rules) and answers with the gear (netBuy).
      this.netClient.buy(id);
      return { ok: false, item: null, reason: 'phase', message: '구매 요청 중…', spent: 0 };
    }
    const r = this.buyLoadout.buy(id, eco, 'local', { armor: this.combat.armor });
    this.buyMenu.feedback(r.message, r.ok);
    if (r.ok && r.armor !== undefined) this.combat.armor = r.armor;
    else if (r.ok && r.item?.weapon) this.applyBuyLoadout(r.item.id);
    return r;
  }

  /** Issues the bought gear to the player's WeaponSystem; draws `draw` (catalog id) or the best weapon held. */
  private applyBuyLoadout(draw?: string): void {
    if (!this.weapons) return;
    if (this.mode === 'duel') {
      // 1대1: no buying; both players carry the deathmatch loadout (refilled every round).
      this.playerSlotKeys = null;
      this.weapons.setLoadout(DEFAULT_LOADOUT);
      return;
    }
    const entries = this.buyLoadout.weapons();
    this.playerSlotKeys = entries.map((e) => e.slotKey);
    const idx = draw ? entries.findIndex((e) => e.item.id === draw) : 0;
    this.weapons.setLoadout(
      entries.map((e) => e.item.weapon!),
      Math.max(idx, 0),
    );
  }

  /** "출격 확정": the round goes live on the next tick for everyone at once. */
  confirmReady(): void {
    // Only the host ends the buy time for the room.
    if (!this.netClient) this.teamMatch?.ready();
    this.closeBuyMenu(true);
  }

  openBuyMenu(): void {
    const tm = this.teamMatch;
    if (!tm?.buyOpen || !this.combat?.alive || this.buyMenuOpen) return;
    this.renderThumbnails();
    this.buyMenuOpen = true;
    this.updateBuyMenu();
    this.buyMenu.show();
    this.scoreboardHeld = false;
    if (this.input.active) this.input.release();
  }

  /**
   * Closes the buy menu. `relock`: capture the mouse again (works from a
   * click or key press; if the browser refuses, the pause menu shows and the
   * game waits). Otherwise (Esc) the pause menu shows. `silent`: just hide.
   */
  closeBuyMenu(relock: boolean, silent = false): void {
    if (!this.buyMenuOpen) return;
    this.buyMenuOpen = false;
    this.buyMenu.hide();
    this.accumulator = 0;
    if (silent || this.input.active) return;
    if (relock) this.input.requestLock();
    else {
      this.hud.setPaused(true);
      this.hud.setReady('일시정지됨');
    }
  }

  /**
   * Per frame: close the buy menu when buying ends (buy time up, the round
   * went live, the match changed) and refresh it while open. It is opened
   * with B (not automatically: closing it on time-out cannot re-capture the
   * mouse without a click, so the game would wait on the pause menu).
   */
  private updateBuyPhase(): void {
    const tm = this.teamMatch;
    if (this.buyMenuOpen && !(tm?.buyOpen && this.combat?.alive)) this.closeBuyMenu(true);
    if (this.buyMenuOpen) this.updateBuyMenu();
  }

  private updateBuyMenu(): void {
    const tm = this.teamMatch;
    if (!tm?.economy) return;
    this.buyMenu.update({ timeLeft: tm.phaseLeft, money: tm.economy.money('local'), loadout: this.buyLoadout, armor: this.combat?.armor ?? 0 });
  }

  /** HUD slot strip; in the team match the numbers are the keys (1 primary, 2 secondary, 3 knife). */
  private updateLoadoutHud(slot = this.weapons?.slot ?? 0): void {
    if (!this.weapons) return;
    this.hud.setLoadout(
      this.weapons.loadout.map((w) => this.weaponName(w.def, false)),
      slot,
      this.playerSlotKeys?.map((k) => k + 1),
    );
  }

  /**
   * Weapon images for the menu's Weapons page and the buy menu: rendered
   * once, on first need. The buy menu also shows the models of weapons that
   * are not implemented yet (catalog previews), once their GLB has loaded.
   */
  private renderThumbnails(): void {
    if (this.thumbnailsDone) return;
    this.thumbnailsDone = true;
    const env = this.viewModel.scene.environment;
    void renderWeaponThumbnails(this.renderer, env, DEFAULT_LOADOUT, (id, url) => {
      this.hud.menu.setWeaponThumbnail(id, url);
      this.buyMenu.setThumbnail(id, url);
    })
      .then(async () => {
        // Buy-menu-only weapons (not in the standard loadout), once their GLB is in.
        const extra = CATALOG.flatMap((i) => (i.weapon && !DEFAULT_LOADOUT.includes(i.weapon) ? [i.weapon] : []));
        await this.weaponModels;
        await renderWeaponThumbnails(this.renderer, env, extra, (id, url) => this.buyMenu.setThumbnail(id, url));
        // Locked weapons that already have a model (catalog previews).
        const previews = CATALOG.filter((i) => i.preview?.kind === 'gltf');
        const ready = await Promise.all(
          previews.map((i) =>
            loadGltfScene((i.preview as { url: string }).url).then(
              () => true,
              (err) => (console.warn(`[buy] ${i.id} model unavailable, keeping the icon`, err), false),
            ),
          ),
        );
        const loaded = previews.filter((_, k) => ready[k]).map((i) => ({ id: i.id, view: i.preview! }));
        await renderWeaponThumbnails(this.renderer, env, loaded, (id, url) => this.buyMenu.setThumbnail(id, url));
      })
      .catch((err) => console.warn('[menu] weapon thumbnails unavailable', err));
  }

  // --- Multiplayer ----------------------------------------------------------------

  /** True in a multiplayer room (host or client). */
  get online(): boolean {
    return !!this.netHost || !!this.netClient;
  }

  get mapId(): string {
    return this.mapDef.id;
  }

  get mapName(): string {
    return this.mapDef.name;
  }

  mapNameOf(id: string): string {
    return MAPS.find((m) => m.id === id)?.name ?? id;
  }

  /** Member id → team in a team match room (host: its own roster; member: from the host's match state). */
  private netTeams = new Map<string, 'blue' | 'red'>();

  teamOf(memberId: string): 'blue' | 'red' | null {
    if (this.netHost) return this.netHost.teams().find(([id]) => id === memberId)?.[1] ?? null;
    return this.netTeams.get(memberId) ?? null;
  }

  netTeamsChanged(): void {
    if (this.net?.room) this.onNetRoom?.(this.net.room);
    this.duelSeatChanged();
    this.teamSeatChanged();
  }

  // --- Rooms without bots (deathmatch / team; 1대1 never has bots) ------------------------------

  /** The policy the current match was set up with (a change from the host restarts it). */
  private appliedBots = true;

  /** Empty places are played by bots: always offline and in 1대1 (its own rules); in a room, the room's setting. */
  get botsAllowed(): boolean {
    return !this.netHost || this.mode === 'duel' || this.net?.room?.bots !== false;
  }

  /**
   * Host: every seat nobody plays is out of the match in a room without bots, and a seat someone takes
   * is back in (placed: a spawn point in deathmatch, its team's spot before a round; during a live round
   * it waits for the next one, like anyone who died). Called on setup and whenever a seat changes hands.
   */
  syncBench(): void {
    const squad = this.squad;
    if (!squad || this.netClient) return;
    const allowed = this.botsAllowed;
    for (const b of squad.bots) {
      const out = !allowed && !b.remote;
      if (out === b.benched) continue;
      squad.setBenched(b, out);
      if (out) {
        this.match?.bench(b.id);
        this.teamMatch?.bench(b.id);
        continue;
      }
      this.match?.unbench(b.id);
      this.teamMatch?.unbench(b.id);
      if (this.match) {
        const avoid = [this.player?.position, ...squad.bots.filter((o) => o !== b && o.alive).map((o) => o.position)].filter((p): p is THREE.Vector3 => !!p);
        squad.spawnFree(b, avoid);
      } else if (this.teamMatch && this.teamMatch.phase === 'prep' && this.teamSpawns) {
        // Its place in the round-start order (startRound), so nobody shares a spot.
        const t = b.team as Team;
        const before = squad.bots.slice(0, squad.bots.indexOf(b)).filter((o) => o.team === t).length;
        const list = this.spawnsOf(t);
        const s = list[((t === 'blue' ? 1 : 0) + before) % list.length];
        squad.spawnAt(b, s.position, s.yaw);
      }
    }
  }

  /** A team room without bots waiting for players: 'join' before its first round, 'rejoin' after a team emptied. */
  teamWait: 'join' | 'rejoin' | null = null;
  /** A new match is seating the room's members (setupMode → NetHost.onSetup). */
  private seatingRoom = false;
  /** A room member: the host's team wait as last sent with the match state (null: not waiting). */
  netTeamWait: TeamWaitMsg | null = null;

  /** The host's team wait for the members: why, and the team with nobody (the host is BLUE, so RED). */
  get teamWaitState(): TeamWaitMsg | null {
    return this.teamWait && this.netHost && this.mode === 'team' ? [this.teamWait, 'red'] : null;
  }

  /** The round banner while a team room without bots waits, worded for this player's team (host or member alike). */
  private teamWaitText(): string | null {
    const w = this.netClient ? this.netTeamWait : this.teamWaitState;
    if (!w || this.mode !== 'team') return null;
    const [kind, short] = w;
    if (short === this.localTeam) return '봇 없는 방 — 우리 팀에 플레이어가 더 오기를 기다리는 중';
    return kind === 'join' ? '봇 없는 방 — 상대 팀 플레이어를 기다리는 중 (방 코드를 알려 주세요)' : '봇 없는 방 — 상대 팀에 플레이어가 없어 기다리는 중';
  }

  /**
   * The host's match is under way (a change of the bot setting would start it over): not over, and not a
   * team room still waiting for its first opponent (nothing has started there).
   */
  get netMatchInProgress(): boolean {
    if (!this.netHost) return false;
    if (this.teamMatch) return !this.teamMatch.over && this.teamWait !== 'join';
    return !!this.match && !this.match.over;
  }

  /** Someone plays on the other team (the host is always BLUE). */
  private teamOpponentsHere(): boolean {
    return !!this.squad?.bots.some((b) => b.team === 'red' && !!b.remote);
  }

  /** A team room without bots, on the host, nobody on the other team: the match holds still. */
  private teamHeld(): boolean {
    if (this.mode !== 'team' || !this.netHost || this.botsAllowed || !this.teamMatch || this.teamMatch.over) return false;
    if (!this.teamOpponentsHere() && !this.teamWait) this.teamWait = 'join';
    return !!this.teamWait;
  }

  /** A seat changed hands in a team room without bots: start (or pick up) the match once both teams have players. */
  private teamSeatChanged(): void {
    const tm = this.teamMatch;
    if (this.seatingRoom) return;
    if (this.mode !== 'team' || !this.netHost || this.botsAllowed || !tm || tm.over) {
      this.teamWait = null;
      return;
    }
    const here = this.teamOpponentsHere();
    const w = this.teamWait;
    if (here && w) {
      this.teamWait = null;
      if (w === 'join') {
        // The first opponent is here: a fresh match from round 1.
        this.restartMatch();
      } else {
        // Players again on both sides: the round that was cut off is played again from its start.
        tm.restartRound();
        this.startRound(false);
      }
    } else if (!here && !w) {
      this.teamWait = tm.history.length > 0 || tm.phase === 'live' ? 'rejoin' : 'join';
    }
  }

  // --- 1대1 ---------------------------------------------------------------------------

  /** 1대1 waiting for its opponent: 'join' before the first one arrives, 'rejoin' while a dropped one may come back. */
  duelWait: { kind: 'join' | 'rejoin'; left: number; name: string } | null = null;

  /** The 1대1 opponent's seat is played by a room member. */
  private duelOpponentHere(): boolean {
    return !!this.squad?.bots[0]?.remote;
  }

  /** 1대1 on the host, its opponent not here: the match holds still. */
  private duelHeld(): boolean {
    if (this.mode !== 'duel' || this.netClient || !this.teamMatch || this.teamMatch.over) return false;
    if (!this.duelOpponentHere() && !this.duelWait) this.duelWait = { kind: 'join', left: Infinity, name: '' };
    return !!this.duelWait;
  }

  /** The opponent seat changed hands (a member came, left, or came back). */
  private duelSeatChanged(): void {
    const tm = this.teamMatch;
    if (this.mode !== 'duel' || this.netClient || !tm || tm.over) return;
    const here = this.duelOpponentHere();
    const w = this.duelWait;
    if (here && w) {
      this.duelWait = null;
      if (w.kind === 'join') {
        // The opponent is here: a fresh match from round 1 (the seat's earlier AI record is not the player's).
        this.restartMatch();
      } else {
        // Back in time: the round that was cut off is played again from its start.
        tm.restartRound();
        this.startRound(false);
      }
    } else if (!here && !w) {
      const left = this.netHost?.lastLeftName ?? '';
      const started = tm.history.length > 0 || tm.phase === 'live';
      this.duelWait = started ? { kind: 'rejoin', left: DUEL_REJOIN_SECONDS, name: left } : { kind: 'join', left: Infinity, name: '' };
    }
  }

  /** One tick of waiting: a dropped opponent that does not come back in time loses the match. */
  private stepDuelWait(dt: number): void {
    const w = this.duelWait;
    if (!w || w.kind !== 'rejoin') return;
    w.left = Math.max(0, w.left - dt);
    if (w.left === 0) {
      this.duelWait = null;
      this.teamMatch?.forfeit('red');
    }
  }

  get netAiming(): boolean {
    return this.scoped || (this.inputState.aim && this.input.active);
  }

  /** This player's equipped weapon skins (owned ones only: LoadoutService), for the room. Cosmetic. */
  get netSkinClaims(): Record<string, string> {
    return ownClaims(this.account);
  }

  get netWeaponId(): string {
    return this.weapons?.weapon.def.id ?? '';
  }

  get netUse(): boolean {
    return this.inputState.use && this.input.active && !this.buyMenuOpen;
  }

  /**
   * Plays in the room `session` just entered: the host runs the match here
   * (its mode and map); a member waits for the host's mode, loads it and
   * gets a character.
   */
  async startMultiplayer(session: NetSession): Promise<void> {
    const room = session.room;
    if (!room) return;
    this.net = session;
    session.handlers = {
      message: (from, d) => {
        if (this.netHost) this.netHost.receive(from, d);
        else if (from === this.net?.room?.hostId) this.netClient?.receive(d);
      },
      joined: (m) => {
        this.netHost?.announce(m.id);
        if (this.net?.room) this.onNetRoom?.(this.net.room);
      },
      gone: (id) => {
        this.netHost?.memberGone(id);
        if (this.net?.room) this.onNetRoom?.(this.net.room);
      },
      host: (id) => {
        if (this.net?.room) this.onNetRoom?.(this.net.room);
        void this.onNetHostChanged(id);
      },
      room: (r) => {
        this.onNetRoom?.(r);
        // The host changed the bot setting: the match starts over with it (everyone keeps their seat).
        if (this.netHost && this.map && !this.loadingMap && this.botsAllowed !== this.appliedBots) this.restartMatch();
      },
      closed: () => this.leaveMultiplayer('closed'),
    };
    this.hud.menu.setMatchLocked(true);
    this.hud.setMapSelectEnabled(false);
    if (room.hostId === session.id) await this.becomeHost(room);
    else this.becomeClient();
  }

  /** Called when the room changes (lobby view); set by the multiplayer panel. */
  onNetRoom: ((room: RoomInfo) => void) | null = null;
  /** Called when the game leaves multiplayer by itself (connection lost). */
  onNetEnded: ((reason: 'closed' | 'left' | 'moved') => void) | null = null;

  /** Back to single player (the room is left; the connection stays with the panel). */
  leaveMultiplayer(reason: 'closed' | 'left' | 'moved' = 'left'): void {
    if (!this.net) return;
    const session = this.net;
    this.net = null;
    session.handlers = {};
    if (reason === 'left') session.leave();
    this.netHost?.stop();
    this.netHost = null;
    this.syncBackgroundTicker();
    this.netClient?.dispose();
    this.netClient = null;
    this.netTeams.clear();
    this.netTeamWait = null;
    this.localTeam = 'blue';
    this.mode = this.matchSettings.mode;
    this.hud.menu.setMatchLocked(false);
    this.hud.setMapSelectEnabled(!this.loadingMap);
    // Moved to another room by the party leader: that room's match starts next (no single-player round between).
    if (this.map && reason !== 'moved') this.restartMatch();
    this.onNetEnded?.(reason);
  }

  private async becomeHost(room: RoomInfo): Promise<void> {
    this.netTeamWait = null;
    this.netClient?.dispose();
    this.netClient = null;
    this.localTeam = 'blue';
    this.mode = room.mode;
    this.netHost = new NetHost(this, this.net!);
    this.syncBackgroundTicker();
    if (room.map !== this.mapDef.id && MAPS.some((m) => m.id === room.map)) await this.switchMap(room.map);
    else this.restartMatch();
  }

  private becomeClient(): void {
    this.netTeamWait = null;
    this.netHost?.stop();
    this.netHost = null;
    this.syncBackgroundTicker();
    this.netClient?.dispose();
    this.netClient = new NetClient(this, this.net!, this.matchSettings.botLook);
    this.scene.add(this.netClient.puppets.group);
    // Waiting for the host's mode: nobody to fight yet.
    this.teardownMode();
    this.match = null;
    this.teamMatch = null;
    this.matchHud.setVisible(false);
    this.teamHud.setVisible(false);
  }

  private async onNetHostChanged(id: string): Promise<void> {
    if (!this.net?.room) return;
    if (id === this.net.id) await this.becomeHost(this.net.room);
    else this.netClient?.hostChanged();
  }

  async netMode(mode: 'deathmatch' | 'team', map: string): Promise<void> {
    while (this.loadingMap) await new Promise((r) => setTimeout(r, 100));
    this.mode = mode;
    if (map !== this.mapDef.id && MAPS.some((m) => m.id === map)) await this.switchMap(map);
    else if (this.map) {
      this.setupMode();
      this.beginMode();
      this.accumulator = 0;
    }
  }

  netYou(_id: string, team: string | null): void {
    this.localTeam = team === 'red' ? 'red' : 'blue';
    const t = this.mode === 'team' || this.mode === 'duel' ? this.localTeam : undefined;
    if (this.combat) this.combat.team = t;
    if (this.weapons) this.weapons.team = t;
  }

  netMatch(m: MatchState | TeamMatchState, bomb: BombStateMsg | null, who?: readonly [string, string][], tw?: unknown): void {
    const c = this.netClient;
    if (!c) return;
    this.netTeamWait = m.kind === 'dm' ? null : teamWaitOf(tw);
    const teams = new Map<string, 'blue' | 'red'>();
    if (Array.isArray(who)) for (const w of who) if (Array.isArray(w) && typeof w[0] === 'string' && (w[1] === 'blue' || w[1] === 'red')) teams.set(w[0], w[1]);
    if ([...teams].join() !== [...this.netTeams].join()) {
      this.netTeams = teams;
      this.netTeamsChanged();
    }
    const rename = (id: string) => c.id(id);
    if (m.kind === 'dm') {
      this.match = applyMatch(this.match, m, rename);
      this.teamMatch = null;
    } else {
      this.teamMatch = applyTeamMatch(this.teamMatch, m, rename);
      this.match = null;
    }
    if (bomb && this.map) {
      this.bomb ??= new BombObjective(this.map.bombSites);
      applyBomb(this.bomb, bomb, rename);
    } else if (!bomb) this.bomb = null;
  }

  netSpawn(m: Extract<ToClient, { k: 'spawn' }>): void {
    const p = this.player;
    if (!p) return;
    if (m.round) {
      this.closeBuyMenu(false, true);
      this.clearGrenades();
      this.buyMenu.clearFeedback();
      this.impacts.clear();
      this.blood.clear();
      this.fx.clear();
    this.casings.clear();
    this.pendingCases.length = 0;
      this.spectateIndex = 0;
      this.hud.setDeathNote(null);
    }
    p.teleport(new THREE.Vector3(...m.p), m.yaw);
    p.velocity.set(0, 0, 0);
    if (m.loadout) this.setNetLoadout(m.loadout, m.grenades);
    else if (m.alive) this.weapons?.resetForRespawn();
    this.viewModel.resetMotion();
    this.combat?.setFromHost(m.hp, m.armor, m.alive);
    this.body.reset();
    this.hud.setDeath(null, RESPAWN_DELAY);
    this.prevPos.copy(p.position);
    this.prevEyeHeight = p.eyeHeight;
  }

  netHurt(m: Extract<ToClient, { k: 'hurt' }>): void {
    const p = this.player;
    if (!p) return;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const sx = -m.d[0];
    const sz = -m.d[2];
    const angle = Math.atan2(sx * -fz + sz * fx, sx * fx + sz * fz);
    this.hud.showDamage(m.amount, angle);
    // Phase 32: online (a member hit by the host's judgement) the eye flinches the same way.
    if (!m.killed) this.cameraMotion.hurt(angle, m.amount);
    if (m.killed) this.audio.stopGroup('foley');
  }

  netFx(m: Extract<ToClient, { k: 'fx' }>, muzzle: THREE.Vector3 | null, mine: boolean): void {
    const def = WEAPONS[m.w];
    const origin = new THREE.Vector3(...m.o);
    const end = new THREE.Vector3(...m.e);
    const dir = end.clone().sub(origin).normalize();
    const normal = m.n ? new THREE.Vector3(...m.n) : new THREE.Vector3(0, 1, 0);
    if (m.kind === 'target') this.blood.spawn(end, dir, m.head);
    // This player's own rounds already showed their tracer, sound and wall marks.
    if (mine) return;
    if (def) {
      let w = this.netWeapons.get(def.id);
      if (!w) {
        w = new WeaponState(def);
        this.netWeapons.set(def.id, w);
      }
      const result = (m.kind === 'miss' ? { kind: 'miss', end } : { kind: m.kind, point: end, normal, distance: origin.distanceTo(end) }) as HitscanResult;
      this.weaponAudio.onRemoteShot(w, origin, result, this.camera);
      // (The blood of a target hit is already out, above, for every round.)
      this.otherShotFx(m.by, def, muzzle ?? origin, dir, result, false);
    } else if (m.kind === 'world') this.worldImpact(end, normal);
  }

  netHit(m: Extract<ToClient, { k: 'hit' }>): void {
    // The host resolved this player's round as a hit: the same marker and hit sound as a hit in single
    // player, once per round: the host reports each pellet of a shotgun round on its own and they
    // arrive together, so they are collected for a moment (real time: frames may not be running).
    this.netHitFeedback.add(m.head, m.kill);
    this.netHitTimer ??= window.setTimeout(() => {
      this.netHitTimer = null;
      this.netHitFeedback.flush(performance.now() / 1000);
    }, NET_HIT_GATHER_MS);
  }

  netThrow(m: Extract<ToClient, { k: 'throw' }>): void {
    this.grenades?.throw(m.kind, m.by, new THREE.Vector3(...m.eye), new THREE.Vector3(...m.dir).normalize(), new THREE.Vector3(...m.carry));
  }

  netBuy(m: Extract<ToClient, { k: 'buy' }>): void {
    this.buyMenu.feedback(m.message, m.ok);
    if (this.combat) this.combat.armor = m.armor;
    if (m.ok) this.setNetLoadout(m.loadout, m.grenades);
  }

  netBoom(m: Extract<ToClient, { k: 'boom' }>): void {
    const at = new THREE.Vector3(...m.p);
    this.bombFx.explode(at);
    this.weaponAudio.world('c4.explode', at, 1, this.camera, 400);
  }

  netRestart(): void {
    this.matchHud.hideResults();
    this.teamHud.hideResults();
    this.match = null;
    this.teamMatch = null;
    this.bomb = null;
    this.bombFx.clear();
    this.clearGrenades();
    this.impacts.clear();
    this.blood.clear();
    this.fx.clear();
    this.casings.clear();
    this.pendingCases.length = 0;
    this.buyLoadout.reset();
    this.beginMatchRecord();
  }

  /** The host's word on this player's gear (team match): catalog ids → the weapon system. */
  private setNetLoadout(ids: readonly string[], grenades: { flash: number; smoke: number } | null): void {
    this.buyLoadout.restore(ids, grenades);
    if (this.teamMatch || this.mode === 'team') this.applyBuyLoadout();
  }

  /** A round fired by a remote player, resolved here: what the host sees of it. */
  showNetShot(bot: Bot, weapon: WeaponDefinition, origin: THREE.Vector3, dir: THREE.Vector3, result: HitscanResult): void {
    const i = this.squad?.bots.indexOf(bot) ?? -1;
    const model = i >= 0 ? this.squad!.models[i] : null;
    const muzzle = new THREE.Vector3();
    if (model) {
      model.onShot();
      model.object.updateMatrixWorld(true);
      model.muzzle.getWorldPosition(muzzle);
    } else muzzle.copy(origin);
    let w = this.netWeapons.get(weapon.id);
    if (!w) {
      w = new WeaponState(weapon);
      this.netWeapons.set(weapon.id, w);
    }
    this.weaponAudio.onRemoteShot(w, origin, result, this.camera);
    this.otherShotFx(bot.id, weapon, muzzle, dir, result);
  }

  /**
   * Someone else's round (a bot, a room member, the host as a member sees it): muzzle flash, tracer and
   * spent case at its weapon, the impact where it hit. A shotgun round comes as one message per pellet:
   * its flash and case are shown once (per shooter within 60 ms), every pellet keeps its tracer and impact.
   */
  private otherShotFx(shooter: string, def: WeaponDefinition, muzzle: THREE.Vector3, dir: THREE.Vector3, result: HitscanResult, blood = true): void {
    const end = result.kind === 'miss' ? result.end : result.point;
    if (def.category !== 'melee') {
      const last = this.lastShotFx.get(shooter) ?? -Infinity;
      if (this.fxClock - last > 0.06 || this.fxClock < last) {
        this.lastShotFx.set(shooter, this.fxClock);
        this.fx.flash(muzzle, dir, WORLD_FLASH[def.category]);
        // A case from a shooter close enough to see it (medium quality and up).
        if (this.quality !== 'low' && muzzle.distanceToSquared(this.camera.position) < 25 * 25) {
          _caseRight.crossVectors(dir, UP).normalize();
          _casePort.copy(muzzle).addScaledVector(dir, -0.35).addScaledVector(_caseRight, 0.04);
          const e = EJECT[def.category];
          _caseVel.copy(_caseRight).multiplyScalar(e.side + Math.random() * 0.5).addScaledVector(UP, e.up + Math.random() * 0.4).addScaledVector(dir, -e.back);
          this.casings.eject(def.category, _casePort, _caseVel);
        }
      }
      this.fx.tracer(muzzle, end);
    }
    if (result.kind === 'world') this.worldImpact(result.point, result.normal);
    else if (result.kind === 'target' && blood) this.blood.spawn(result.point, dir, result.zone === 'head');
  }

  private hasStarted = false;
  private thumbnailsDone = false;

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.viewModel.setAspect(this.camera.aspect);
    this.lobbyBackdrop.setAspect(this.camera.aspect);
  };
}

/** Small seeded PRNG (mulberry32) for reproducible bot behaviour (`?seed=`). */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Unit view direction for a yaw / pitch (the camera's -Z). */
function viewDir(yaw: number, pitch: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/** Vertical field of view (degrees) that magnifies `base` by `zoom`. */
function scopedFov(base: number, zoom: number): number {
  return (2 * Math.atan(Math.tan((base * Math.PI) / 360) / zoom) * 180) / Math.PI;
}

/** Weapon card data straight from the weapon definition (no invented stats). */
function menuWeapon(def: WeaponDefinition, slot: number): MenuWeapon {
  const stats =
    def.magazineSize > 0
      ? [
          { label: '탄약', value: `${def.magazineSize} / ${def.reserveAmmo}` },
          { label: '연사', value: `${def.fireRate} RPM` },
          { label: '피해', value: String(def.damage.base) },
        ]
      : [
          { label: '사거리', value: `${def.damage.maxRange} m` },
          { label: '피해', value: String(def.damage.base) },
        ];
  return { slot, id: def.id, name: def.displayName, category: def.category, stats };
}
