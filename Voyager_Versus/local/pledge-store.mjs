// 3.22.2: a dated snapshot of what the RSI pledge store had on sale, for the prize wheel's "add from the pledge store".
// Read once through the store's own pages on the date below; Voyager does not call the store itself. Prices are US
// dollars before tax, the standard (not sale, not warbond) price. Each line is "cents:name;name;…".
// Not in the snapshot: the Subscribers Store (it needs a subscriber sign-in), gift cards and physical merchandise.
// Whether an item can be bought as a gift is only shown at checkout ("Buying as a gift?"), so check before promising it.
export const PLEDGE_STORE_DATE='2026-12-30';
const GEAR=`
8900:"Red Alert" Weapons & Armor Collection
8450:Weapons & Armor Collection
5500:2956 Racing Gear Pack
5250:‘Starchaser’ Complete Combat Pack
5000:Ultimate Ascension Kit
3500:Celebration Gear Pack
3200:2955 Racing Suit Pack
2600:Derivation - Bundle
1900:CDS ADP-mk4 ‘Red Alert’ Gear Pack;RRS Morozov-SH 'Red Alert' Gear Pack;Caldera Novikov ‘Ascension’ Gear Pack
1800:Greycat Quicksilver Paint and Armor Kit;Greycat Harvester Paint and Armor Kit;Greycat Black Cherry Paint and Armor Kit
1750:Quirinus Tech Artimex ‘Lodestone’ Gear Pack;Quirinus Tech Artimex ‘Canuto’ Gear Pack;Quirinus Tech Artimex ‘Wildwood’ Gear Pack;Greycat Aril 'Red Alert' Gear Pack;Quirinus Tech Artimex ‘Red Alert’ Gear Pack;CC’s Conversions Aves ‘Starchaser’ Gear Pack;Quirinus Tech Artimex ‘Starchaser’ Gear Pack;‘Starchaser’ Cover Fire Combat Pack
1600:RRS Arden-SL ‘Archangel’ Gear Pack;RRS Arden-SL ‘Rime’ Gear Pack;RRS Arden-SL ‘Red Alert’ Gear Pack;RSI Venture ‘Ascension’ Gear Pack
1500:Greycat Black Cherry Armor Set;Greycat Harvester Armor Set;Greycat Quicksilver Armor Set;Syang Fabrication Xanthule ‘Ascension’ Gear Pack;2955 Racing Weapons Pack
1400:CDS ADP-mk4 “Red Alert” Armor;RRS Morozov-SH “Red Alert” Armor;Novikov Ascension Exploration Suit;Caldera Pembroke ‘Starchaser’ Edition
1300:Origin Racing Gear Pack;Star Kitten Racing Gear Pack;Murray Cup Racing Gear Pack
1250:CCC Aves Armor;Aves Talon Armor;Aves Talon Shrike Armor;Quirinus Tech Artimex “Wildwood” Armor;Quirinus Tech Artimex “Canuto” Armor;Quirinus Tech Artimex “Lodestone” Armor;Greycat Aril “Red Alert” Armor;Quirinus Tech Artimex “Red Alert” Armor;CCC Aves ‘Starchaser’ Armor;Quirinus Tech Artimex ‘Starchaser’ Armor
1200:Venture Armor Ascension
1100:RRS Arden-SL “Rime” Armor;RRS Arden-SL “Archangel” Armor;RRS Arden-SL “Red Alert” Armor
1000:Xanthule Ascension Suit;Cargo Career Kit;Combat Career Kit;Medical Career Kit - Medium;Salvage Career Kit;Mining Career Kit;Ready for Anything Career Kit
800:Mirai Racing Suit;Origin 350r Racing Suit;Virgil Tailwind ‘Kruger’ Flight Suit;Virgil Tailwind ‘Anvil’ Flight Suit
500:Behring P6-LR "Rime" Sniper Rifle;Behring P6-LR "Archangel" Sniper Rifle;Gemini A03 "Canuto" Sniper Rifle;Gemini A03 "Wildwood" Sniper Rifle;Gemini A03 "Lodestone" Sniper Rifle;Behring P8-SC "Red Alert" SMG;Gallant "Red Alert" Assault Rifle;Gemini A03 "Red Alert" Sniper Rifle;Demeco "Red Alert" LMG;Ravager-212 "Red Alert" Shotgun;S71 Ascension Rifle;Karna Ascension Rifle;Kastak Arms Devastator ‘Starchaser’ Shotgun;Gemini C54 ‘Starchaser’ SMG;Gemini F55 ‘Starchaser’ LMG
400:Giocoso Helmet - Ivory;Giocoso Helmet - Obsidian;Giocoso Helmet - Azure;Coda Ascension Pistol
350:RSI Gear Pack;Consolidated Outland Gear Pack;Crusader Gear Pack;Origin Gear Pack;Aegis Gear Pack;Drake Gear Pack;Tumbril Gear Pack;Argo Gear Pack;Anvil Gear Pack;MISC Gear Pack`;
const ADDONS=`
9000:Galaxy - Med Bay Module
8000:Galaxy - Refinery Module
7000:Galaxy - Cargo Module
3600:Shiv Bodykit Collection
1500:Star Citizen Novella
1250:Kruger Laser Weapons Kit;Kruger Ballistic Weapons Kit
1200:Shiv - Slasher Bodykit;Shiv - Barebones Bodykit;Shiv - Lunatic Bodykit
1000:Full Star Citizen Soundtrack (Digital);42 page book “The Making of Star Citizen” (Digital);Aurora Mk II Cargo Module;Aurora Mk II Combat Module
800:Kruger Snub Ballistic Weapons Kit
500:Game universe map;Handle Change Pass
400:Kruger Snub Laser Weapons Kit`;
const PACKS=`
54000:MOLE & MOTH Duo Pack
38500:Anvil Dropship Pack
13000:Golem Duo Pack
12500:HM6 Auxilia & MFC Pack;MXC Trio Pack
7500:ATLS Duo Pack
6000:Star Citizen First Flight Pack`;
const SHIPS=`
60000:Liberator
55000:Galaxy Complete - 2 Year
52500:Liberator - 2 Year
47500:600i Explorer
44500:Galaxy Hospital - 2 Year
43500:Galaxy Refinery - 2 Year
42500:Galaxy Freighter - 2 Year
40000:Galaxy
36000:Galaxy - 2 Year
33000:Caterpillar
31500:Mole;Constellation Mk IV Aquila
30000:Constellation Mk V Centaurus
25000:400i
24000:Constellation Mk IV Andromeda;Scorpius
22000:Terrapin;Defender;Hyūn
21000:Hurricane
20000:A1 Spirit;Constellation Mk IV Taurus;Hyūn
19000:RAFT
18500:Sabre Comet;Sabre Firebird;Sabre Peregrine;Sabre Raven EX
17500:Freelancer MIS;Vulture;Zeus Mk II ES;F7C Hornet Mk II;Zeus Mk II CL;Sabre;Prospector
15000:Freelancer MAX;Mantis;Marauder
14000:HM6 Ballista
13500:Freelancer DUR;Marauder
12500:C1 Spirit
11000:Freelancer;HM6 Centurion;Cutlass Black;M60
10000:L-21 Wolf;Hull A;HM6 Auxilia
9500:M60
9000:Gladius;Golem OX;HM6 Auxilia
8500:Avenger Warlock
8000:Nomad
7500:Avenger Titan Renegade;Arrow;ROC-DS
7000:325a;Syulen
6500:315p;Reliant Kore;135c;C8R Pisces;Intrepid
6000:Avenger Stalker;125a;300i;Avenger Titan;Golem;Salvation
5500:Mustang Gamma;Cyclone;ROC
5000:Ursa Rover;100i;Cutter Scout;Cutter Rambler;MFC
4500:C8X Pisces Expedition;Mule;Cutter;X1;ATLS GEO;Aurora Mk II;MFC;Skylark
4000:Mustang Beta;Dragonfly Black;STV;ATLS;UTV;Skylark
3500:P-72 Archimedes
3000:Mustang Alpha;Pulse;Pulse LX
1500:PTV Buggy`;
const PAINTS=`
5500:890 Jump - 3 Paint Pack
5000:Racing Paint Collection
2200:890 Jump - Meridian Paint;Perseus - Repute Paint;Perseus - Shoreline Camo Paint;Perseus - Mariner Camo Paint;Tiburon - Enforcer Paint;Tiburon - Colmillos Paint
1900:Carrack - Polar Paint;Hammerhead - Polar Paint
1650:Polaris - Sirius Paint;Polaris - Apex Paint;890 Jump - Penumbra Paint;890 Jump - Skyline Paint;Perseus - Deadfire Paint;Perseus - Resilient Paint;Perseus - Flintlock Paint;Perseus - Adamantine Paint;Perseus - Aftermath Paint;Tiburon - Pinnacle Paint
1600:Prowler - Polar Paint;Hercules - Frostbite Paint;Hercules - Argent Paint;Hercules - Dryad Paint;600i - Sterling Paint;Hull C - Dusk Paint;Hull C - Horizon Paint;Hull C - Empyrean Paint;Tyilui - Agapanthia Paint;Tyilui - Ch.iing Paint;Tyilui - Tatomidae Paint
1400:Carrack - Stormbringer Paint;Hammerhead - Stormbringer Paint;Ironclad - Wind Chill Paint;Ironclad - Commando Paint;Ironclad - Sediment Paint;Liberator - Brigade Paint;Liberator - Last Light Paint;Liberator - Galahad Paint
1300:Starfarer - Storm Surge Paint;Valkyrie - Splinter Paint;Redeemer - Polar Paint;Redeemer - Scrubland Paint;Redeemer - Valencia Paint;Caterpillar - Mistwalker Paint;Stinger - Mamba Paint;Paladin - Downstream Paint;MOTH - Sundial Paint;Railen - Agapanthia Paint;Railen - Ch.iing Paint;Railen - Malachitus Paint;MOTH - Stargazer Paint;Caterpillar - Deck the Hull Paint;Caterpillar - IceBreak Paint
1150:Prowler - Stormbringer Paint;Hercules - Timberline Paint;Hercules - Draco Paint;Hercules - Cerberus Paint;Hercules - Sylvan Paint;600i - Cold Forge Paint
1100:Constellation Mk IV - Invictus Blue and Gold Paint;Retaliator - Twilight Paint;Mercury - Polar Paint;Caterpillar - Polar Paint;Vanguard - Frostbite Paint;Defender - Platinum Paint;Constellation Mk IV - Polar Paint;Ares - Polar Paint;400i - Polar Paint;Defender - Polar Paint;Constellation Mk IV - Auspicious Red Monkey Paint;Ares - Scrubland Paint;Eclipse - Ambush Paint;San'tok.yāi - Yilen Paint;Starlancer - Atlantic Paint;Guardian - Burnout Paint;Meteor - Shimmer Paint;Apollo - Delphi Paint;Guardian - Eventide Paint;Hermes - Paragon Paint;Hermes - Disco Paint;Hull B - Dusk Paint;Hull B - Horizon Paint;Hull B - Empyrean Paint;M80 - Slate Camo Paint;Prowler - Darkrift Paint;Prowler - Elysian Paint;Constellation Mk IV - Exploration Paint;Constellation Mk IV - False Colors Paint;Constellation Mk IV - UEE Distinguished Service Paint;Constellation Mk IV - High Roller Paint;Constellation Mk IV - Nightbreak Paint;Constellation Mk IV - Emerald Paint;Constellation Mk IV - ArcCorp Paint;Constellation Mk IV - Crusader Paint;Constellation Mk IV - Hurston Paint;Constellation Mk IV - microTech Paint;Hyūn - Chui'ā Paint;Hyūn - Ch.iing Paint;Hyūn - Suii Paint;Scorpius - Deck the Hull Paint;Scorpius - IceBreak Paint;Terrapin - Deck the Hull Paint;Terrapin - IceBreak Paint;400i - IceBreak Paint;400i - Deck the Hull Paint
900:Starfarer - Black Paint;Starfarer - Light Grey Paint;Valkyrie - Light Grey Paint;Valkyrie - Sage Paint;Sabre - Polar Paint;Hurricane - Polar Paint;Prospector - Polar Paint;Mantis - Polar Paint;Razor - Polar Paint;Khartu-al - Polar Paint;Redeemer - Seraphim Paint;Redeemer - Underworld Paint;Vulture - Carbonide Paint;Vulture - Longhorn Paint;Vulture - Carnival Paint;Hurricane - Flashfire Paint;Hurricane - Waylay Paint;Fortune - Reserve Paint;Razor - Mirai Racing Paint;Asgard - Last Light Paint;Asgard - Savannah Paint;Asgard - Sand Sea Paint;Stinger - Pit Viper Paint;Stinger - Black Widow Paint;Paladin - Galahad Paint;Paladin - Carmine Paint;Shiv - Blue Blossom Paint;Shiv - Nightmare Paint;Paladin - Steadfast Paint;Clipper - Holt Camo Paint;MOTH - Rockwell Paint;MOTH - Tide Pool Paint;Sabre - Star Kitten Paint;Stingray - Domain Camo Paint;Asgard - Sky Forge Paint;MOTH - Skylight Paint;Galaxy - Luster Paint;Galaxy - Bravura Paint;Galaxy - Candor Paint;Freelancer - Deck the Hull Paint;Freelancer - IceBreak Paint;Prospector - IceBreak Paint;Prospector - Deck the Hull Paint;Spirit - IceBreak Paint;Spirit - Deck the Hull Paint;Vulture - IceBreak Paint;Vulture - Deck the Hull Paint
750:Constellation Mk IV - Dark Green Paint;Retaliator - Grey Paint;Caterpillar - Stormbringer Paint;Mercury - Skyrider Paint;Mercury - Equinox Paint;Mercury - Blackguard Paint;Mercury - Silver Spark Paint;Vanguard - Timberline Paint;Constellation Mk IV - White Heron Paint;Constellation Mk IV - Black Heron Paint;Constellation Mk IV - Orange Heron Paint;Ares - Cinder Paint;Ares - Outrider Paint;400i - Calacatta Paint;400i - Stratus Paint;400i - Afterglow Paint;Constellation Mk IV - Stormbringer Paint;400i - Stormbringer Paint;Defender - Stormbringer Paint;Scorpius - Blight Paint;Scorpius - Sunburn Paint;Scorpius - Storm Cloud Paint;Ares - Celestial Blue Paint;Eclipse - Knockout Paint;Corsair - Eternity Paint;Corsair - Commando Paint;Corsair - Hinterland Paint;Scorpius - Avalanche Paint;Scorpius - Shock Force Paint;Starlancer - Snowcap Paint;Starlancer - Wildcat Paint;Terrapin - Vitality Paint;Terrapin - Seabed Paint;Guardian - Red Skies Paint;Guardian - Desert Dusk Paint;Guardian - Peninsula Paint;Guardian - Blackout Paint;Starlancer - Bonfire Paint;Starlancer - Tellus Paint;Prowler - Hamada Paint;Prowler - Torchbearer Paint;Meteor - Bolide Paint;Meteor - Skylark Paint;Apollo - Lifeline Paint;Apollo - Frontline Paint;Apollo - Shockwave Paint;Prowler - Panthera Paint;Hermes - Lockdown Paint;M80 - Dynasty Paint;M80 - Afterglow Paint;Guardian - Stormburst Paint;Starlancer - Updraft Paint;Guardian - Vector Paint;Constellation Mk V - Convergence Paint;Constellation Mk V - Heritage Paint;Constellation Mk V - Patrician Paint;Constellation Mk V - Blackthorn Paint
700:Freelancer - Storm Surge Paint;Nomad - Jackal Paint;Nomad - Polar Paint;Gladius - Frostbite Paint;Nova Tank - Gunmetal Paint;Hawk - Frostbite Paint;Cutlass - Mistwalker Paint;RAFT - Polar Paint;Herald - Polar Paint;Buccaneer - Polar Paint;HM6 - Polar Paint;HM6 - Ranger Paint;Cutlass - Cypress Paint;Cutlass - Hawthorn Paint;Hull A - Empyrean Paint;Hull A - Horizon Paint;Hull A - Dusk Paint;HM6 - Sandstorm Paint;HM6 - Ice Storm Paint;Storm - Landfall Paint;Storm - Frost Line Paint;Storm - Darkside Paint;San'tok.yāi - Xuā’cha Paint;Wolf - Sylvan Camo Paint;Wolf - Frost Camo Paint;Wolf - Iceflash Paint;Wolf - Ranger Camo Paint;M50 - Murray Cup Paint;Basher - Nightmare Paint;Basher - Blue Blossom Paint;HM6 - Arbor Camo Paint;M60 - Vireo Camo Paint;M60 - Agent Noir Paint;Nomad - Deck the Hull Paint;Nomad - IceBreak Paint;Gladius - Deck the Hull Paint;Gladius - IceBreak Paint
600:Sabre - Stormbringer Paint;Hurricane - Stormbringer Paint;Prospector - Stormbringer Paint;Mantis - Stormbringer Paint;Razor - Stormbringer Paint;Khartu-al - Stormbringer Paint;Vulture - Assembly Paint;Prospector - Nebula Paint;Vulture - Pyrite Paint;SRV - Dark Storm Paint;SRV - Sky Blue Paint;SRV - Overcast Paint;Spirit - Valor Paint;Spirit - Ruby Paint;Spirit - Resolute Paint;Spirit - Allegiant Paint;Spirit - Radiant Paint;Spirit - Stalwart Paint;F7 Hornet Mk II - Icebound paint;F7A Hornet Mk II - Simoom Paint;Sabre - Windbreak Paint;Sabre - Landslide Paint;Retaliator - Underbrush Paint;Retaliator - Calico Paint;Retaliator - Backlash Paint;Sabre - Firebreak Paint;Sabre - Harvest Paint;ATLS - Carbon Black Paint;Zeus Mk II - Frontier Paint;Zeus Mk II - Solar Paint;Zeus Mk II - Starscape Paint;Zeus Mk II - Sunswept Paint;F7 Hornet Mk II - Bracken Paint;F7 Hornet Mk II - Regalia Paint;F7 Hornet Mk II - Blacksmith Paint;Fortune - Luminance Paint;Fortune - Windfall Paint;F7 Hornet Mk II - Quicksand Paint;F7 Hornet Mk II - Silva Paint;F7 Hornet Mk II - Tigerveil Paint;F7 Hornet Mk II - Fortitude Paint;Shiv - Spectre Paint;Clipper - Apis Paint;Clipper - Firewall Paint;Fortune - Iceberg Paint;Stingray - Manta Paint;Stingray - Protocol Paint;Clipper - Basalt Paint;Sabre - Beyond Paint;Sabre - Tribunal Paint;Sabre - Darkshade Paint;Marauder - Splendor Paint;Marauder - Hardstrike Paint;Marauder - Bloodlet Paint
500:Arrow - Twilight Paint;Avenger - Splinter Paint;100 series - Blue Ametrine Paint;100 series - Slate Camo Paint;100 series - Flame Paint;100 Series - Frostbite Paint;Reliant - Frostbite Paint;Cyclone - Frostbite Paint;Dragonfly - Mistwalker Paint;Mustang - Polar Paint;C8 Pisces - Scrubland Paint;C8 Pisces - Heartbeat Paint;Fury - Templar Paint;Fury - Wasteland Paint;Avenger - Shroud Paint;Cutter - Carnival Paint;Cutter - Pyrite Paint;Lynx - Moonshadow Paint;Lynx - Nebula Paint;Fury - Tengu Paint;Syulen - Ch.iing Paint;Syulen - Chui’ā Paint;Cutter - Noble Paint;Pulse - Undertow Paint;Pulse - Nightrider Paint;ATLS - Ironside Paint;Intrepid - Wavefront;Pulse - Star Kitten Paint;Mustang - Murray Cup Paint;Archimedes - Murray Cup Paint;Golem - Faultline Paint;ATLS - Safety Orange Paint;MXC - Boreal Paint;Salvation - Safeguard Paint;MXC - Timberwolf Camo Paint;Golem - Greysteel Paint;Aurora Mk II - Shade Paint;Aurora Mk II - Medallion Paint;Nox - Star Kitten Paint;Fury - Mirai Racing Paint;UTV - Resistor Camo Paint;UTV - Bonanza Paint;Starlite - Empyrean Paint;Starlite - Dusk Paint;MXC - Steelheart Paint;100 Series - Deck the Hull Paint;100 Series - IceBreak Paint;Avenger - IceBreak Paint;Avenger - Deck the Hull Paint;Cutter - IceBreak Paint;Cutter - Deck the Hull Paint;Golem - IceBreak Paint;Golem - Deck the Hull Paint;Ursa - IceBreak Paint;Ursa - Deck the Hull Paint;Archimedes - Deck the Hull Paint;Archimedes - IceBreak Paint
450:Freelancer - Black Paint;Talon - Crimson Paint;Talon - Cobalt Paint;Gladius - Timberline Paint;Nova Tank - Timberline Paint;Nova Tank - Ember Storm Paint;Hawk - Timberline Paint;Cutlass - Coalfire Paint;Buccaneer - Stormbringer Paint;Herald - Stormbringer Paint;HM6 - Sidewinder Paint;RAFT - Anchor Paint;RAFT - Hazard Paint;Cutlass - Saurian Paint;Wolf - Rosso Paint;Wolf - Antilles Paint;Basher - Razorburn Paint;HM6 - Stonefall Paint;HM6 - Firefront Paint;M60 - Sunblur Paint
400:Nomad - Sandstone Paint;Nomad - Conifer Paint;Nomad - Cherry Blossom Paint
300:Arrow - Tan and Green Paint;Arrow - Light Green and Grey Paint;Arrow - Metallic Grey Paint;Avenger - Olive Green Paint;M50 - Stormbringer Paint;M50 - Polar Paint;ROC - Black Cherry Paint;ROC - Harvester Paint;ROC - Quicksilver Paint;100 Series - Timberline Paint;Reliant - Timberline Paint;Cyclone - Timberline Paint;Dragonfly - Coalfire Paint;Mustang - Stormbringer Paint;HoverQuad - Lightspeed Paint;HoverQuad - Terminus Paint;HoverQuad - Copperhead Paint;Mule - Reburn Paint;Mule - Bushwacker Paint;STV - Electric Green Paint;STV - Cobalt Grey Paint;C8 Pisces - Responder Paint;Cutter - Light Beam Paint;Cutter - Wind Chill Paint;Mustang - Guardian Paint;Avenger - Ironweave Paint;Fury - Cloudburst Paint;Fury - Sunrise Paint;Cutter - Rockslide Paint;Cutter - Caiman Paint;Cutter - Tectonic Paint;X1 - Blueshift Paint;X1 - Shadow Paint;X1 - Supersonic Paint;Pulse - Corona Paint;Ursa - Aja Paint;Ursa - Oasis Paint;MPUV - Storm Grey Paint;MPUV - Sunlight Paint;Pulse - Crossfire Paint;ATLS - Lionheart Paint;CSV - Primer Paint;CSV - Jolt Paint;Intrepid - Fusion;Intrepid - Altair;Golem - Coalheart Paint;ATLS - Granite Paint;MXC - Baracus Paint;MXC - Brushwood Paint;Salvation - Disco Paint;Salvation - Chimaera Paint;MXC - Cadet Paint;Golem - Strongheart Paint;Aurora Mk II - Caspian Paint;Aurora Mk II - Obscurity Paint;Pitbull - Hardstrike Paint;Pitbull - Bloodlet Paint;Pitbull - Wind Chill Paint;Starlite - Bonfire Paint;MXC - Backwoods Camo Paint;MXC - Purslane Paint;MXC - Filament Paint;Skylark - Blackthorn Paint;Skylark - Patrician Paint;Skylark - Heritage Paint;Skylark - Convergence Paint`;
// kind = the chooser on the Subathon tab; group = the wheel's own colour group
const WEAPON=/(Rifle|SMG|LMG|Shotgun|Pistol)$|Weapons Pack|Combat Pack|Weapons Kit/;
export const PLEDGE_KINDS={armour:'Armour, suits and gear packs',weapons:'Weapons and weapons packs',paints:'Paints',addons:'Ship modules, bodykits and extras',packs:'Ship packs and game package',ships:'Ships and vehicles (every one)'};
function parse(text,kind,group){const out=[];for(const line of text.split('\n')){const at=line.indexOf(':');if(at<1)continue;const price=Number(line.slice(0,at))/100;
  for(const raw of line.slice(at+1).split(';')){const name=raw.replace(/\s+/g,' ').trim();if(name)out.push({name,price,kind:typeof kind==='function'?kind(name):kind,group});}}return out;}
let cache=null;
// Every item once (the dearer price wins when the store lists a name twice, e.g. a warbond and a standard pledge).
export function pledgeStore(){if(cache)return cache;const seen=new Set(),items=[];
  for(const x of [...parse(GEAR,n=>WEAPON.test(n)?'weapons':'armour','gear'),...parse(ADDONS,n=>WEAPON.test(n)?'weapons':'addons','other'),...parse(PACKS,'packs','bundle'),...parse(SHIPS,'ships','ship'),...parse(PAINTS,'paints','paint')]){
    const key=x.name.toLowerCase();if(seen.has(key))continue;seen.add(key);items.push(x);}
  const counts={};for(const x of items)counts[x.kind]=(counts[x.kind]||0)+1;
  return cache={date:PLEDGE_STORE_DATE,kinds:PLEDGE_KINDS,counts,items};}
