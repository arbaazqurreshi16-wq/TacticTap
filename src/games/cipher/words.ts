/**
 * Original everyday word bank for Cipher Grid. Each word carries category tags that the
 * computer uses as clue words (tags are never board words).
 */
const RAW = `
apple:food,plant,sweet,round,farm|banana:food,plant,sweet|bread:food,kitchen,farm|cheese:food,kitchen,farm|honey:food,sweet,nature
cookie:food,sweet,kitchen,round|pizza:food,hot,round,party|soup:food,hot,kitchen,water|pepper:food,hot,plant,garden|lemon:food,plant,round
carrot:food,plant,garden,farm|onion:food,plant,garden,round|rice:food,farm,plant|salt:food,kitchen,water|sugar:food,sweet,kitchen
cake:food,sweet,party|candy:food,sweet,party|egg:food,farm,round,kitchen|butter:food,kitchen,farm|coffee:food,hot,office
tea:food,hot,plant|pie:food,sweet,round,kitchen|noodle:food,kitchen,hot|cherry:food,sweet,plant,round|grape:food,plant,sweet,round
corn:food,farm,plant|milk:food,farm,cold,kitchen|ice:cold,water,glass|snow:cold,water,sky,nature|frost:cold,nature,night
glacier:cold,water,nature|igloo:cold,home|winter:cold,time|scarf:cold,clothing|glove:cold,clothing,sport,body
boot:clothing,cold,travel|jacket:clothing,cold|hat:clothing,party|shirt:clothing,office|sock:clothing,body
dress:clothing,party|belt:clothing,metal|button:clothing,round,tech|pocket:clothing,money|ring:metal,round,sound,body
crown:metal,round,money,game|coin:metal,money,round,game|key:metal,home,tool,music|lock:metal,home,tool|nail:metal,tool,sharp,body
hammer:tool,metal,wood,sound|saw:tool,sharp,wood,metal|drill:tool,metal,sound,tech|rope:tool,sport,travel|ladder:tool,home,wood
bucket:tool,water,farm|shovel:tool,garden,metal|rake:tool,garden,farm|needle:tool,sharp,metal,clothing,health|scissors:tool,sharp,metal,school,paper
knife:tool,sharp,kitchen,metal|fork:kitchen,metal,sharp|spoon:kitchen,metal,round|plate:kitchen,round|bowl:kitchen,round,sport
cup:kitchen,sport,round|oven:kitchen,hot,home|kettle:kitchen,hot,water,metal,sound|fridge:kitchen,cold,home,tech|sink:kitchen,water,home
pan:kitchen,hot,metal|table:home,wood,kitchen,office|chair:home,wood,office|sofa:home|bed:home,night
lamp:home,light,night,office|candle:light,hot,party,night|mirror:home,glass,light|window:home,glass,light,tech|door:home,wood
roof:home,city|fence:garden,wood,farm|pillow:home,night|blanket:home,cold,night|clock:time,home,round,sound
watch:time,metal,tech,body|calendar:time,paper,office|alarm:time,sound,night|morning:time,light,sky|evening:time,night,sky
season:time,nature|century:time,school|birthday:time,party,sweet|sun:sky,hot,light,space,round|moon:sky,night,space,round,light
star:sky,night,space,light|cloud:sky,water,tech,nature|rain:sky,water,nature|storm:sky,water,sound,nature|thunder:sky,sound,nature
rainbow:sky,light,water,nature|wind:sky,nature,fast|comet:space,sky,fast|rocket:space,fast,tech,travel|planet:space,round,nature
orbit:space,round|astronaut:space,travel,tech|telescope:space,glass,tech,night|galaxy:space,night,light|river:water,nature,travel
ocean:water,nature,travel|lake:water,nature,cold|wave:water,sound,sport|beach:water,hot,nature,travel|island:water,nature,travel
bridge:city,water,travel,metal|boat:water,travel,vehicle|ship:water,travel,vehicle,metal|anchor:water,metal,travel|shell:water,nature,round,animal
fish:animal,water,food|whale:animal,water,sound|shark:animal,water,sharp,fast|crab:animal,water,food,sharp|dolphin:animal,water,fast,sound
octopus:animal,water|frog:animal,water,garden|duck:animal,water,farm,sky|owl:animal,night,sky,school|eagle:animal,sky,fast,sharp
parrot:animal,sky,sound,nature|bee:animal,sweet,garden,sound|ant:animal,garden,nature|spider:animal,night,tech|butterfly:animal,garden,sky
snail:animal,garden,round|horse:animal,farm,fast,sport,travel|cow:animal,farm,food|pig:animal,farm,money|sheep:animal,farm,clothing,night
goat:animal,farm|chicken:animal,farm,food|rabbit:animal,garden,fast|fox:animal,fast,nature,night|wolf:animal,night,cold,sound
bear:animal,cold,nature|lion:animal,hot,sound|tiger:animal,fast,sharp|monkey:animal,nature,game|elephant:animal,sound,nature
giraffe:animal,nature|camel:animal,hot,travel|penguin:animal,cold,water|mouse:animal,tech,home|cat:animal,home,night
dog:animal,home,sport|turtle:animal,water,round|snake:animal,sharp,nature,game|dragon:animal,hot,game,sky|tree:plant,nature,wood,garden
leaf:plant,nature,garden|flower:plant,garden,sweet,party|rose:plant,garden,sharp,sweet|grass:plant,garden,sport,farm|seed:plant,garden,farm,round
root:plant,garden,nature|forest:plant,nature,wood|cactus:plant,hot,sharp|mushroom:plant,food,nature,round|pine:plant,wood,cold,nature
bamboo:plant,wood,nature|mountain:nature,cold,travel,sky|volcano:nature,hot|desert:nature,hot,travel|cave:nature,night
rock:nature,music,sound|stone:nature,home|sand:nature,hot,water,time|fire:hot,light,nature,fast|smoke:hot,sky
spark:hot,light,fast,tech|lava:hot,nature|battery:tech,metal|robot:tech,metal,game|laptop:tech,office,school
phone:tech,sound,office|camera:tech,light,glass,travel|screen:tech,light,glass|cable:tech,metal|signal:tech,sound,sky
email:tech,office|password:tech,office|radio:tech,music,sound|speaker:tech,music,sound|piano:music,sound,wood,home
guitar:music,sound,wood|drum:music,sound,round,party|violin:music,sound,wood|flute:music,sound|trumpet:music,sound,metal
song:music,sound,party|dance:music,party,sport,body|band:music,party,sound|whistle:sound,sport,music|bell:sound,metal,school,time
echo:sound,nature|football:sport,game,round|tennis:sport,game|golf:sport,game,garden|boxing:sport,body,game
racket:sport,game,sound|helmet:sport,clothing,metal,travel|medal:sport,metal,round|trophy:sport,metal,game|goal:sport,game,office
swim:sport,water,body|skate:sport,cold,fast|bicycle:sport,travel,vehicle|car:vehicle,travel,fast,city,metal|bus:vehicle,travel,city,school
train:vehicle,travel,fast,metal|plane:vehicle,travel,sky,fast|taxi:vehicle,city,travel|truck:vehicle,travel,metal|tractor:vehicle,farm,metal
wheel:vehicle,round,travel|engine:vehicle,metal,tech,hot|road:travel,city|map:travel,paper,school|ticket:travel,paper,money,party
suitcase:travel,clothing|passport:travel,paper|hotel:travel,city,night|tent:travel,nature,night,home|compass:travel,metal,round,nature
tower:city,sky,metal|street:city,travel|park:city,garden,nature,game|market:city,food,money|bank:money,city,water
museum:city,school|library:school,paper,city|pencil:school,paper,wood,sharp|eraser:school,office|ruler:school,office
book:school,paper|notebook:school,paper,tech|chalk:school|teacher:school|exam:school,paper,time
desk:school,office,wood,home|glue:school,paper,tool|letter:paper,office,school|stamp:paper,office,travel,money|envelope:paper,office
newspaper:paper,city,time|card:paper,game,party,money|dice:game,party|puzzle:game,paper,school|kite:game,sky,paper
balloon:party,sky,round,game|gift:party,money,paper|mask:party,clothing,health,game|costume:party,clothing,game|confetti:party,paper
wallet:money,office|price:money|gold:money,metal,light|silver:money,metal,light|diamond:money,sharp,light,glass
pearl:money,water,round|heart:body,health,game|brain:body,school,health|hand:body,tool,game|foot:body,sport,travel
eye:body,light|ear:body,sound,music|tooth:body,sharp,health|bone:body,health|nose:body
doctor:health|nurse:health|pill:health,round|bandage:health,clothing|hospital:health,city
vitamin:health,food|shadow:light,night,game|torch:light,hot,night,travel|lantern:light,night,party|bottle:glass,water,kitchen,party
jar:glass,kitchen,sweet|lens:glass,light,tech|crystal:glass,light,money|vase:glass,home,garden|bubble:water,round,party
umbrella:water,sky,clothing,travel|towel:water,home|soap:water,home,health|cabin:wood,home,nature,cold|barn:farm,wood,home
log:wood,nature,tech|box:paper,home,game|basket:farm,sport,kitchen|broom:home,tool|nest:animal,home,nature
web:tech,animal,nature|net:sport,water,tech|chip:food,tech,game|jungle:nature,plant,animal,hot|hill:nature,travel
valley:nature,farm|dawn:time,light,sky|noon:time,light,hot|midnight:time,night,party|week:time,school,office
holiday:time,party,travel|picnic:food,party,garden,nature|lunch:food,school,office,time|dinner:food,night,home,kitchen|breakfast:food,kitchen,time
sweater:clothing,cold|pajamas:clothing,night,home|apron:clothing,kitchen|uniform:clothing,school,sport|zipper:clothing,metal
thread:clothing,tool,tech|magnet:metal,tech,school|wire:metal,tech|chain:metal,tool,vehicle|pipe:metal,water,home
iron:metal,clothing,hot|castle:game,home|king:game,money|queen:game,money,party|knight:game,metal
pirate:water,game,money,travel|treasure:money,game|ghost:night,game,party|wizard:game,night,tech|dream:night,sky,time
fan:tech,sport,cold|heater:tech,hot,home|cooler:cold,party|grill:hot,kitchen,party,metal|toast:food,party,hot
popcorn:food,party,hot|lemonade:food,sweet,cold,party|juice:food,sweet,cold|sandwich:food,kitchen,school|salad:food,plant,garden,cold
nut:food,plant,round,tool|bolt:tool,metal,sky,fast|screw:tool,metal|tape:tool,paper,music,office
`;

export interface WordEntry {
  word: string;
  tags: string[];
}

export const WORD_BANK: WordEntry[] = RAW.split(/[|\n]/)
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    const [word, tags] = s.split(":");
    return { word: word.toUpperCase(), tags: tags.split(",").map((t) => t.toUpperCase()) };
  });

export const TAGS_OF = new Map(WORD_BANK.map((w) => [w.word, w.tags]));
export const ALL_TAGS = [...new Set(WORD_BANK.flatMap((w) => w.tags))].sort();
