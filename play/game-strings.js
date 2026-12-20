import { language, t, viewerText } from '../locale.js';

export const labels = {
  title: ['Играть в Висагинасе', 'Žaisk Visagine'],
  intro: ['Гуляйте по городу с другими игроками. Регистрация не нужна.', 'Tyrinėk miestą su kitais žaidėjais. Registruotis nereikia.'],
  name: ['Имя в игре', 'Žaidėjo vardas'],
  nameHint: ['До 18 символов', 'Iki 18 simbolių'],
  nameError: ['Введите имя из 1–18 символов без управляющих знаков.', 'Įvesk 1–18 simbolių vardą be valdymo ženklų.'],
  profileError: ['Не удалось сохранить персонажа. Попробуйте ещё раз.', 'Nepavyko išsaugoti veikėjo. Bandyk dar kartą.'],
  menu: ['Меню игры', 'Žaidimo meniu'],
  settings: ['Настройки', 'Nustatymai'],
  profile: ['Персонаж', 'Veikėjas'],
  jacket: ['Цвет куртки', 'Striukės spalva'],
  zoom: ['Масштаб камеры', 'Kameros mastelis'],
  save: ['Сохранить', 'Išsaugoti'],
  resume: ['Продолжить', 'Tęsti'],
  recover: ['Выбраться, если застряли', 'Ištrūkti įstrigus'],
  soundSetting: ['Звук', 'Garsas'],
  voiceTitle: ['Голосовой чат', 'Pokalbiai balsu'],
  voiceNote: [
    'Вас услышат игроки рядом с вами в городе, в радиусе 28 м. Чат открытый. Звук передаётся через LiveKit. Нажмите на микрофон ещё раз, чтобы выйти из чата.',
    'Tave girdės žaidėjai, esantys iki 28 m nuo tavęs žaidime. Pokalbis viešas. Garsas perduodamas per „LiveKit“. Jei nori baigti pokalbį, dar kartą paspausk mikrofoną.',
  ],
  voiceCancel: ['Отмена', 'Atšaukti'],
  voiceAccept: ['Включить', 'Įjungti'],
  voiceStart: ['Включить голосовой чат с игроками рядом', 'Kalbėtis su netoliese esančiais žaidėjais'],
  voiceAbort: ['Отменить подключение к голосовому чату', 'Atšaukti jungimąsi prie pokalbio'],
  voiceStop: ['Микрофон включён. Выйти из голосового чата', 'Mikrofonas įjungtas. Baigti pokalbį'],
  location: ['Место старта', 'Pradžios vieta'],
  back: ['На карту', 'Grįžti į žemėlapį'],
  join: ['Войти в город', 'Įeiti į miestą'],
  joining: ['Подключаемся…', 'Jungiamasi…'],
  controls: ['Управление в игре', 'Žaidimo valdymas'],
  time: ['Время в городе', 'Miesto laikas'],
  players: ['Игроки', 'Žaidėjai'],
  speed: ['Скорость', 'Greitis'],
  damage: ['Повреждения', 'Pažeidimai'],
  unit: ['км/ч', 'km/val.'],
  options: ['Настройки игры', 'Žaidimo parinktys'],
  info: ['Сведения и управление', 'Informacija ir valdymas'],
  sound: ['Отключить звук', 'Nutildyti garsą'],
  unmute: ['Включить звук', 'Įjungti garsą'],
  exit: ['Выйти на карту', 'Grįžti į žemėlapį'],
  radar: ['Ближайшие улицы и объекты. Север сверху.', 'Artimiausios gatvės ir objektai. Šiaurė viršuje.'],
  keyboard: [
    'Стрелки или WASD — движение. Пробел — тормоз транспорта. E — действие. M — включить или выключить звук. Esc — меню.',
    'Rodyklės arba WASD — judėti. Tarpo klavišas — stabdyti transporto priemonę. E — veiksmas. M — įjungti arba išjungti garsą. Esc — meniu.',
  ],
  touchHelp: [
    'Джойстик слева управляет движением. Кнопки справа отвечают за действия и тормоз транспорта.',
    'Judėk kairėje esančiu valdikliu. Mygtukais dešinėje atlik veiksmus ir stabdyk transporto priemonę.',
  ],
  touch: ['Сенсорное управление', 'Jutiklinis valdymas'],
  brake: ['Тормоз', 'Stabdyti'],
  use: ['Действие', 'Veiksmas'],
};

export const jacketNames = [
  ['Оранжевая', 'Oranžinė'], ['Синяя', 'Mėlyna'], ['Зелёная', 'Žalia'],
  ['Красная', 'Raudona'], ['Фиолетовая', 'Violetinė'], ['Белая', 'Balta'],
];

export const locations = {
  resume: ['Последнее местоположение', 'Paskutinė vieta'],
  city: ['Улица Парко · автомобили', 'Parko g. · automobiliai'],
  cycle: ['Велостоянка', 'Dviračių stovai'],
  stop: ['Городской автобус · следующая остановка', 'Miesto autobusas · kita stotelė'],
  depot: ['Автовокзал', 'Autobusų stotis'],
  kayak: ['Причал для каяков', 'Baidarių prieplauka'],
  pedal: ['Водные велосипеды', 'Vandens dviračiai'],
  row: ['Гребной клуб', 'Irklavimo klubas'],
  basketball: ['Баскетбол', 'Krepšinis'],
  football: ['Футбол', 'Futbolas'],
  tennis: ['Теннис', 'Tenisas'],
  playground: ['Детская площадка', 'Vaikų žaidimų aikštelė'],
  bench: ['Скамейка в парке', 'Suoliukas parke'],
  gerosios: ['Амфитеатр школы «Gerosios vilties»', 'Gerosios vilties amfiteatras'],
  school: ['Школа «Gerosios vilties»', 'Gerosios vilties progimnazija'],
};

const messages = {
  voiceMuted: ['Сначала включите звук в игре.', 'Pirmiausia įjunk žaidimo garsą.'],
  voiceDenied: ['Разрешите доступ к микрофону в настройках браузера.', 'Naršyklės nustatymuose leisk naudoti mikrofoną.'],
  voiceFailed: ['Не удалось включить голосовой чат. Попробуйте ещё раз.', 'Nepavyko įjungti pokalbio balsu. Bandyk dar kartą.'],
  voiceBlocked: ['Чтобы включить звук, нажмите на микрофон ещё раз.', 'Kad įjungtum garsą, dar kartą paspausk mikrofoną.'],
  voiceLost: ['Голосовой чат отключён. Нажмите на микрофон, чтобы вернуться.', 'Pokalbis nutrūko. Jei nori grįžti, paspausk mikrofoną.'],
  'Someone else took that vehicle.': ['Транспорт занял другой игрок.', 'Transporto priemonę užėmė kitas žaidėjas.'],
  'Paddle closer to a dock or shore.': ['Подплывите ближе к причалу или берегу.', 'Priplauk arčiau prieplaukos arba kranto.'],
  'Find space beside the vehicle.': ['Найдите свободное место рядом с транспортом.', 'Rask laisvos vietos šalia transporto priemonės.'],
  'Ball is unavailable': ['Мяч сейчас недоступен.', 'Šiuo metu kamuolio paimti negalima.'],
  'Moved to a clear spot.': ['Вы перемещены на свободное место.', 'Perkelta į laisvą vietą.'],
  'No clear spot found. Try again.': ['Свободного места нет. Попробуйте ещё раз.', 'Laisvos vietos nerasta. Bandykite dar kartą.'],
  'Basket!': ['Попадание!', 'Pataikei!'],
  'Goal!': ['Гол!', 'Įvartis!'],
  'In!': ['Мяч в корте!', 'Kamuolys aikštelėje!'],
  'Wrecked · get out': ['Транспорт разбит. Выйти', 'Transportas sudaužytas. Išlipti'],
  'Go ashore': ['Сойти на берег', 'Išlipti į krantą'],
  'Get out': ['Выйти', 'Išlipti'],
  'Stand up': ['Встать', 'Atsistoti'],
  'Sit down': ['Сесть', 'Atsisėsti'],
  'Board city bus': ['Сесть в автобус', 'Įlipti į autobusą'],
  'Drive car': ['Сесть за руль', 'Vairuoti automobilį'],
  'Drive bus': ['Сесть за руль автобуса', 'Vairuoti autobusą'],
  'Ride bike': ['Сесть на велосипед', 'Važiuoti dviračiu'],
  'Paddle kayak': ['Сесть в каяк', 'Plaukti baidare'],
  'Use pedal boat': ['Сесть на водный велосипед', 'Plaukti vandens dviračiu'],
  'Row boat': ['Грести на лодке', 'Irkluoti valtį'],
  'Throw ball': ['Бросить мяч', 'Mesti kamuolį'],
  'Shoot basket': ['Бросить в корзину', 'Mesti į krepšį'],
  'Kick ball': ['Ударить по мячу', 'Spirti kamuolį'],
  'Hit ball': ['Отбить мяч', 'Atmušti kamuolį'],
  'Jump and play': ['Попрыгать', 'Pašokinėti'],
  'Ride swing': ['Покачаться на качелях', 'Pasisupti'],
  'Play hopscotch': ['Сыграть в классики', 'Šokinėti per klases'],
  'Climb rope pyramid': ['Взобраться на верёвочную пирамиду', 'Lipti virvių piramide'],
  'Balance on rope course': ['Пройти по канату', 'Eiti virve'],
  'Stop playing': ['Закончить игру', 'Baigti žaisti'],
  'Pick up ball': ['Поднять мяч', 'Paimti kamuolį'],
};

const stopPrompts = [
  ['Get off · ', 'Выйти на остановке', 'Išlipti stotelėje'],
  ['Cancel stop · ', 'Отменить запрос остановки', 'Atšaukti prašymą sustoti'],
  ['Get off at ', 'Запросить остановку', 'Paprašyti sustoti'],
];

const seconds = {
  ru: {one: 'секунда', few: 'секунды', many: 'секунд', other: 'секунды'},
  lt: {one: 'sekundė', few: 'sekundės', many: 'sekundės', other: 'sekundžių'},
};
const pluralRules = {ru: new Intl.PluralRules('ru'), lt: new Intl.PluralRules('lt')};

export function gameText(message) {
  if (Object.hasOwn(messages, message)) return t(...messages[message]);
  if (typeof message !== 'string' || !message) return '';
  for (const [prefix, ru, lt] of stopPrompts) {
    if (message.startsWith(prefix)) {
      const name = message.slice(prefix.length);
      return t(`${ru} «${name}»`, `${lt} „${name}“`);
    }
  }
  const wait = /^(Cancel wait|Wait for bus) · (\d+)s$/.exec(message);
  if (wait) {
    const [, action, value] = wait;
    const locale = language();
    const count = Number(value);
    const unit = seconds[locale][pluralRules[locale].select(count)];
    const label = action === 'Cancel wait' ? t('Отменить ожидание', 'Atšaukti laukimą') : t('Ждать автобус', 'Laukti autobuso');
    return `${label} · ${count} ${unit}`;
  }
  return viewerText(message);
}
