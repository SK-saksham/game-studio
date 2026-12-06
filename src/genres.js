// Built-in genre knowledge base: used offline, and as grounding for the LLM when online.
module.exports = {
  platformer: {
    label: 'Platformer', category: 'Action', keywords: ['platform', 'jump', 'mario', 'metroidvania', 'side-scroll', 'side scroll'],
    mechanics: ['run and jump with variable jump height', 'collect coins/gems', 'stomp or avoid patrolling enemies', 'reach the exit flag', 'coyote time for forgiving jumps'],
    assets: ['Kenney Platformer Pack (CC0)', 'OpenGameArt platformer tiles', 'Freesound jump/coin SFX'],
    topics: ['platformer', 'html5-game']
  },
  shooter: {
    label: 'Space Shooter', category: 'Action', keywords: ['shoot', 'shmup', 'space', 'bullet', 'alien', 'galaga', 'invader', 'asteroid'],
    mechanics: ['move and auto/hold fire', 'waves of enemies with increasing speed', 'power-ups (rapid fire, shield)', 'score multiplier for streaks', 'boss every N waves'],
    assets: ['Kenney Space Shooter Redux (CC0)', 'OpenGameArt shmup sprites', 'Freesound laser SFX'],
    topics: ['shooter', 'shmup', 'html5-game']
  },
  runner: {
    label: 'Endless Runner', category: 'Arcade', keywords: ['runner', 'endless', 'run', 'dash', 'subway', 'dino', 'chase'],
    mechanics: ['auto-run with jump/duck', 'procedurally spawned obstacles', 'speed ramps with distance', 'collectibles for score', 'high-score chase'],
    assets: ['Kenney Pixel Platformer (CC0)', 'OpenGameArt parallax backgrounds'],
    topics: ['endless-runner', 'html5-game']
  },
  breakout: {
    label: 'Brick Breaker', category: 'Arcade', keywords: ['breakout', 'brick', 'paddle', 'arkanoid', 'pong', 'ball'],
    mechanics: ['paddle controls ball angle', 'destructible bricks with HP', 'drop power-ups (wide paddle, multiball)', 'lives and levels', 'combo scoring'],
    assets: ['Kenney Puzzle Pack (CC0)', 'OpenGameArt UI buttons'],
    topics: ['breakout', 'arkanoid', 'html5-game']
  },
  memory: {
    label: 'Memory Puzzle', category: 'Puzzle', keywords: ['memory', 'puzzle', 'match', 'card', 'pairs', 'brain', 'tile'],
    mechanics: ['flip two cards to find pairs', 'move counter and timer', 'grids grow each level', 'combo bonus for streaks', 'star rating by efficiency'],
    assets: ['Kenney Board Game Icons (CC0)', 'OpenGameArt card sets'],
    topics: ['memory-game', 'puzzle-game', 'html5-game']
  },
  snake: {
    label: 'Snake / Collector', category: 'Arcade', keywords: ['snake', 'grid', 'collect', 'eat', 'worm', 'nokia'],
    mechanics: ['grid movement that grows the tail', 'food spawns', 'speed increases per food', 'walls/obstacles per level', 'self-collision ends run'],
    assets: ['Kenney Pixel Shmup (CC0)', 'OpenGameArt retro tiles'],
    topics: ['snake-game', 'html5-game']
  },
  voxel: {
    label: 'Voxel Sandbox (3D)', category: 'Sandbox', is3d: true, keywords: ['minecraft', 'voxel', 'sandbox', 'block world', 'blocks', 'mining', 'mine', 'craft', 'build world', 'cube world'],
    mechanics: ['procedural chunked terrain with biomes, caves and ore', 'mine and place blocks with raycasting', 'day/night cycle with hostile mobs at night', 'inventory hotbar and resource scoring', 'ambient-occlusion lit textured blocks'],
    assets: ['Kenney Voxel Pack (CC0)', 'OpenGameArt pixel textures', 'Freesound ambience'], topics: ['voxel-engine', 'minecraft-clone']
  },
  raft: {
    label: 'Ocean Survival (3D)', category: 'Survival', is3d: true, keywords: ['raft', 'ocean survival', 'sea survival', 'survival', 'castaway', 'shark', 'stranded', 'island survival', 'drift'],
    mechanics: ['float on an expandable raft over animated ocean waves', 'hook floating debris to gather wood, plastic and scrap', 'hunger, thirst and health management', 'build new raft tiles and a water purifier', 'sharks attack the raft; build a radio beacon to be rescued'],
    assets: ['Kenney Pirate Kit (CC0)', 'OpenGameArt water textures', 'Freesound ocean ambience'], topics: ['survival-game', 'threejs-game']
  },
  city: {
    label: 'Open-World City (3D)', category: 'Action', is3d: true, keywords: ['gta', 'open world', 'open-world', 'city', 'drive', 'driving', 'car', 'crime', 'heist', 'taxi', 'police', 'cop', 'racing', 'street'],
    mechanics: ['drive and carjack vehicles in a procedural city with traffic and pedestrians', 'courier, taxi and race missions that pay cash', 'wanted level with police pursuit', 'minimap with mission markers', 'day/night lighting with lit windows'],
    assets: ['Kenney City Kit (CC0)', 'Kenney Car Kit (CC0)', 'OpenGameArt city textures'], topics: ['open-world', 'threejs-game']
  }
};

Object.assign(module.exports, require('./genres-extra'));
