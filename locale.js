const STORAGE_KEY = 'visaginas-map-language';
const listeners = new Set();

function initialLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ru' || saved === 'lt') return saved;
  } catch {
    // The picker also works when the browser blocks storage.
  }

  for (const tag of [...(navigator.languages || []), navigator.language]) {
    const base = tag?.toLowerCase().split('-')[0];
    if (base === 'ru' || base === 'lt') return base;
  }
  return 'ru';
}

let currentLanguage = initialLanguage();

export function language() {
  return currentLanguage;
}

export function t(ru, lt) {
  return currentLanguage === 'lt' ? lt : ru;
}

export function onLanguage(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function updateDocument() {
  document.documentElement.lang = currentLanguage;
  document.title = viewerText('Visaginas · 3D city map');
}

function updatePicker(select) {
  const label = viewerText('Language');
  select.value = currentLanguage;
  select.setAttribute('aria-label', label);
  select.title = label;
}

export function languagePicker() {
  const picker = document.createElement('span');
  picker.className = 'lang-picker';
  picker.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6">
    <circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>
  </svg>`;

  const select = document.createElement('select');
  select.add(new Option('Русский', 'ru'));
  select.add(new Option('Lietuvių', 'lt'));
  for (const option of select.options) option.lang = option.value;
  select.addEventListener('focus', () => updatePicker(select));
  select.addEventListener('change', () => {
    const next = select.value;
    if ((next !== 'ru' && next !== 'lt') || next === currentLanguage) return;
    currentLanguage = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Keep the selection in memory for this visit.
    }
    updateDocument();
    if (!select.isConnected) updatePicker(select);
    // Query mounted pickers so removed HUDs can be garbage-collected.
    document.querySelectorAll('.lang-picker > select').forEach(updatePicker);
    for (const fn of listeners) fn(next);
  });
  updatePicker(select);
  picker.append(select);
  return picker;
}

const PLACES = {
  overview: ['Обзор города', 'Miesto apžvalga'],
  market: ['Рынок на ул. Фестивалё', 'Festivalio turgus'],
  mast: ['Радиомачта · Тайкос, 1', 'Radijo bokštas · Taikos pr. 1'],
  station: ['Автовокзал', 'Autobusų stotis'],
  crane: ['Gervė · Городские часы', 'Gervė · Miesto laikrodis'],
  clock: ['Ул. Парко · Площадь с часами', 'Parko g. · Laikrodžio aikštė'],
  grove: ['Цветущие вишни', 'Žydinčios vyšnios'],
  promenade: ['Аллея Седулинос', 'Sedulinos alėja'],
  terraces: ['Террасы Висагино', 'Visagino terasos'],
  steps: ['Ступени на аллее Седулинос', 'Sedulinos alėjos laiptai'],
  stone: ['Камень в честь основания города', 'Miesto įkūrimo akmuo'],
  avenue: ['Аллея Седулинос', 'Sedulinos alėja'],
  gardens: ['Дождевые сады', 'Lietaus sodai'],
  fountain: ['Фонтан Saulutė', 'Fontanas „Saulutė“'],
  bridge: ['Мост на ул. Парко', 'Parko g. tiltas'],
  underpass: ['Подземный переход на ул. Висагино', 'Visagino g. požeminė perėja'],
  letters: ['Буквы VISAGINAS · Аллея Висагино', 'VISAGINAS raidės · Visagino alėja'],
  banga: ['Banga', 'Banga'],
  lake: ['Озеро и пляж', 'Ežeras ir paplūdimys'],
  sandplay: ['Детская площадка на пляже', 'Paplūdimio žaidimų aikštelė'],
  boats: ['Прокат лодок', 'Valčių nuoma'],
  rowing: ['База гребли и байдарок', 'Irklavimo ir baidarių bazė'],
  tennis: ['Теннисные корты', 'Teniso kortai'],
  stadium: ['Стадион', 'Stadionas'],
  stands: ['Западная трибуна', 'Vakarinė tribūna'],
  vilties: ['Детская площадка на ул. Вильтес', 'Vilties g. žaidimų aikštelė'],
  veteranu: ['Детская площадка на ул. Ветерану', 'Veteranų g. žaidimų aikštelė'],
  playground: ['Детская площадка на ул. Фестивалё', 'Festivalio g. žaidimų aikštelė'],
  partizanu: ['Детская площадка на ул. Партизану', 'Partizanų g. žaidimų aikštelė'],
  statybininku: ['Детская площадка на ул. Статибининку', 'Statybininkų g. žaidimų aikštelė'],
  adventure: ['Верёвочный парк у озера', 'Virvių parkas prie ežero'],
  townhall: ['Самоуправление · Парко, 14', 'Savivaldybė · Parko g. 14'],
  cinema: ['Draugystė', 'Draugystė'],
  parko: ['Ул. Парко · Draugystė и IKI', 'Parko g. · Draugystė ir IKI'],
  gintarelis: ['Gintarėlis', 'Gintarėlis'],
  ezerynas: ['IKI · Ežerynas', 'IKI · Ežerynas'],
  domino: ['Domino', 'Domino'],
  lidl: ['Lidl', 'Lidl'],
  norfa: ['Norfa · Тайкос', 'Norfa · Taikos pr.'],
  maxima: ['Maxima · Тайкос', 'Maxima · Taikos pr.'],
  iki: ['IKI · Тайкос', 'IKI · Taikos pr.'],
  moki: ['Moki Veži', 'Moki Veži'],
  bikuva: ['Bikuva', 'Bikuva'],
  police: ['Полиция', 'Policija'],
  west: ['Западный район', 'Vakarinis rajonas'],
  stop: ['Автобусная остановка', 'Autobusų stotelė'],
  tower: ['Вид на проспект Тайкос', 'Taikos prospekto panorama'],
  viada: ['VIADA · Статибининку, 1', 'VIADA · Statybininkų g. 1'],
  alausa: ['Alauša · Космосо, 3', 'Alauša · Kosmoso g. 3'],
  saitema: ['Saitema · Космосо, 1', 'Saitema · Kosmoso g. 1'],
  garages: ['Гаражи на ул. Космосо', 'Kosmoso garažai'],
  vilties5a: ['Спорткомплекс · Вильтес, 5А', 'Sporto kompleksas · Vilties g. 5A'],
  school: ['Гимназия Atgimimo', 'Atgimimo gimnazija'],
  gerosios: ['Амфитеатр школы Gerosios vilties', 'Gerosios vilties amfiteatras'],
  progimnazija: ['Прогимназия Gerosios vilties', 'Gerosios vilties progimnazija'],
  amphitheatre: ['Амфитеатр гимназии Atgimimo', 'Atgimimo amfiteatras'],
  hospital: ['Висагинская больница', 'Visagino ligoninė'],
  centre: ['Площадь Сантарвес', 'Santarvės aikštė'],
  paul: ['Костёл Святого Павла', 'Šv. Pauliaus bažnyčia'],
  verdenes: ['Спортивные площадки школы Verdenės', 'Verdenės sporto aikštynai'],
  panteleimon: ['Храм Святого Пантелеимона', 'Šv. Panteleimono cerkvė'],
  john: ['Храм Иоанна Крестителя', 'Jono Krikštytojo cerkvė'],
  oldbelievers: ['Старообрядческая моленная', 'Šv. Trejybės sentikių cerkvė'],
  idile: ['Idilė · Энергетику, 5', 'Idilė · Energetikų g. 5'],
  courts: ['Баскетбольная площадка на пляже', 'Paplūdimio krepšinio aikštelė'],
  entry: ['Висагинас · Западный въезд', 'Visaginas · Vakarinis įvažiavimas'],
  elements: ['Человек и стихии', 'Žmogus ir stichijos'],
  cat: ['Кот', 'Katinas'],
  cone: ['Шишка', 'Kankorėžis'],
  return: ['Возвращение', 'Sugrįžimas'],
  sound: ['Звуки природы', 'Gamtos garsai'],
  hills: ['Висагинские холмы', 'Visagino kalnai'],
  east: ['Восточный район', 'Rytinis rajonas'],
};

export function placeName(id, defaultName) {
  return Object.hasOwn(PLACES, id) ? t(...PLACES[id]) : defaultName;
}

const VIEWER_TEXT = {
  'Visaginas': ['Висагинас', 'Visaginas'],
  'Visaginas · 3D city map': ['Висагинас · 3D-карта города', 'Visaginas · 3D miesto žemėlapis'],
  'Loading Visaginas…': ['Загружается карта Висагинаса…', 'Įkeliamas Visagino žemėlapis…'],
  'Map': ['Карта', 'Žemėlapis'],
  'Info': ['Информация', 'Informacija'],
  'Actions': ['Действия', 'Veiksmai'],
  'Language': ['Язык', 'Kalba'],
  'Places': ['Места', 'Vietos'],
  'Go to a place': ['Перейти к месту', 'Pereiti į pasirinktą vietą'],
  'Previous place': ['Предыдущее место', 'Ankstesnė vieta'],
  'Next place': ['Следующее место', 'Kita vieta'],
  'Map controls': ['Управление картой', 'Žemėlapio valdymas'],
  'Face north': ['Повернуть карту на север', 'Pasukti žemėlapį į šiaurę'],
  'Place names': ['Названия мест', 'Vietų pavadinimai'],
  'Traffic, pedestrians, boats and swimmers': ['Транспорт, пешеходы, лодки и пловцы', 'Eismas, pėstieji, valtys ir plaukikai'],
  'Height QA · Colour buildings by storeys': ['Высота зданий · Цвет по числу этажей', 'Pastatų aukštis · Spalva pagal aukštų skaičių'],
  'Building heights': ['Высота зданий', 'Pastatų aukštis'],
  'Navigation help': ['Как пользоваться картой', 'Kaip naudotis žemėlapiu'],
  'Help and data credits': ['Справка и источники данных', 'Pagalba ir duomenų šaltiniai'],
  'Drag to orbit. Right-drag to pan. Scroll or pinch to zoom.': [
    'Перетаскивайте мышью, чтобы вращать карту. Для перемещения удерживайте правую кнопку. Меняйте масштаб колёсиком или двумя пальцами.',
    'Vilkite, kad pasuktumėte žemėlapį. Norėdami jį pastumti, vilkite laikydami dešinįjį pelės mygtuką. Mastelį keiskite ratuku arba dviem pirštais.',
  ],
  'Touch map controls': [
    'Вращайте карту одним пальцем. Перемещайте карту двумя пальцами, сводите или разводите их, чтобы менять масштаб.',
    'Žemėlapį sukite vienu pirštu. Dviem pirštais jį pastumkite, o suglaudę ar praskėtę pirštus keiskite mastelį.',
  ],
  'Move with WASD. Use Q and E to lower or raise the camera. Hold Shift to move faster.': [
    'Перемещайтесь клавишами WASD. Нажимайте Q и E, чтобы опустить или поднять камеру. Удерживайте Shift для ускорения.',
    'Judėkite klavišais WASD. Klavišais Q ir E nuleiskite arba pakelkite kamerą. Norėdami judėti greičiau, laikykite nuspaudę Shift.',
  ],
  'Simulation time': ['Время на карте', 'Žemėlapio laikas'],
  'Time of day': ['Время суток', 'Paros laikas'],
  'Play': ['Запустить время', 'Paleisti laiką'],
  'Pause': ['Остановить время', 'Sustabdyti laiką'],
  'Change speed': ['Изменить скорость времени', 'Keisti laiko greitį'],
  'Play city': ['Играть в городе', 'Žaisti mieste'],
  'Show my location': ['Показать моё местоположение', 'Rodyti mano vietą'],
  'Your location': ['Вы здесь', 'Jūs esate čia'],
  'Finding your location…': ['Определяем ваше местоположение…', 'Nustatoma jūsų vieta…'],
  'Allow location access in your browser to see yourself.': [
    'Чтобы увидеть себя на карте, разрешите браузеру определять ваше местоположение.',
    'Jei norite matyti save žemėlapyje, leiskite naršyklei nustatyti jūsų vietą.'],
  'Location is only available inside the mapped part of Visaginas.': [
    'Показать ваше местоположение можно только в пределах Висагинаса на этой карте.',
    'Jūsų vietą galima rodyti tik žemėlapyje pažymėtoje Visagino dalyje.'],
  'Location is too imprecise. Try again outdoors.': [
    'Недостаточная точность. Попробуйте ещё раз на улице.',
    'Vieta nustatyta per netiksliai. Bandykite dar kartą lauke.'],
  'Location unavailable. Try again.': [
    'Не удалось определить местоположение. Попробуйте ещё раз.',
    'Nepavyko nustatyti vietos. Bandykite dar kartą.'],
  'Storeys': ['Этажи', 'Aukštai'],
  '(pale = inferred)': ['(светлые тона — оценка)', '(šviesūs atspalviai – apytiksliai duomenys)'],
  'Night': ['Ночь', 'Naktis'],
  'Dawn': ['Рассвет', 'Aušra'],
  'Dusk': ['Сумерки', 'Sutemos'],
  'Day': ['День', 'Diena'],
  'contributors': ['участники проекта', 'bendradarbiai'],
  'Lake Visaginas': ['Озеро Висагинас', 'Visagino ežeras'],
  'Gerosios vilties amphitheater': PLACES.gerosios,
  'Visagino autobusų stotis': ['Висагинский автовокзал', 'Visagino autobusų stotis'],
  'Miesto akmuo': ['Городской камень', 'Miesto akmuo'],
  'Parko g. tiltas': ['Мост на ул. Парко', 'Parko g. tiltas'],
  'Visagino ežero paplūdimys': ['Пляж озера Висагинас', 'Visagino ežero paplūdimys'],
  'Irklavimo bazė': ['Гребная база', 'Irklavimo bazė'],
  'Visagino stadionas': ['Висагинский стадион', 'Visagino stadionas'],
  'Jono Krikštytojo Gimimo cerkvė': ['Храм Рождества Иоанна Предтечи', 'Jono Krikštytojo Gimimo cerkvė'],
  'Visagino Jono Krikštytojo Gimimo cerkvė': ['Храм Рождества Иоанна Предтечи', 'Visagino Jono Krikštytojo Gimimo cerkvė'],
  'savivaldybės administracija': ['Администрация самоуправления', 'Savivaldybės administracija'],
  'Visagino savivaldybės administracija': ['Администрация Висагинского самоуправления', 'Visagino savivaldybės administracija'],
  'sporto centras': ['Спортивный центр', 'Sporto centras'],
  'Šv. apaštalo Pauliaus bažnyčia': ['Костёл Святого апостола Павла', 'Šv. apaštalo Pauliaus bažnyčia'],
  'Visagino Šv. apaštalo Pauliaus bažnyčia': ['Костёл Святого апостола Павла', 'Visagino Šv. apaštalo Pauliaus bažnyčia'],
  'Šv. kankinio Panteleimono cerkvė': ['Храм Святого великомученика Пантелеимона', 'Šv. kankinio Panteleimono cerkvė'],
  'Visagino Šv. kankinio Panteleimono cerkvė': ['Храм Святого великомученика Пантелеимона', 'Visagino Šv. kankinio Panteleimono cerkvė'],
  'Šventosios Trejybės sentikių maldos cerkvė': ['Старообрядческий храм Святой Троицы', 'Šventosios Trejybės sentikių maldos cerkvė'],
  'Atgimimo gimnazija': ['Гимназия «Atgimimo»', 'Atgimimo gimnazija'],
  'ligoninė': ['Больница', 'Ligoninė'],
  'Visagino ligoninė': ['Висагинская больница', 'Visagino ligoninė'],
  'Katinas': ['Кот', 'Katinas'],
  'Taikos pr.': ['просп. Тайкос', 'Taikos pr.'],
  'Parko g.': ['ул. Парко', 'Parko g.'],
  'Kosmoso g.': ['ул. Космосо', 'Kosmoso g.'],
  'Vilties g.': ['ул. Вильтес', 'Vilties g.'],
  'Jaunystės g.': ['ул. Яунистес', 'Jaunystės g.'],
  'Energetikų g.': ['ул. Энергетику', 'Energetikų g.'],
  'Veteranų g.': ['ул. Ветерану', 'Veteranų g.'],
  'Partizanų g.': ['ул. Партизану', 'Partizanų g.'],
  'Draugystės g.': ['ул. Драугистес', 'Draugystės g.'],
  'Statybininkų g.': ['ул. Статибининку', 'Statybininkų g.'],
  'Santarvės g.': ['ул. Сантарвес', 'Santarvės g.'],
  'Open this map through a local HTTP server.': ['Откройте эту карту через локальный HTTP-сервер.', 'Atverkite šį žemėlapį per vietinį HTTP serverį.'],
  'Could not load the city. Check your connection and reload the page.': [
    'Не удалось загрузить карту города. Проверьте подключение и обновите страницу.',
    'Nepavyko įkelti miesto žemėlapio. Patikrinkite ryšį ir iš naujo įkelkite puslapį.',
  ],
  'Go online to join the city. You can still explore the map.': [
    'Подключитесь к интернету, чтобы войти в игру. Карту можно смотреть и без интернета.',
    'Prisijunkite prie interneto, kad galėtumėte žaisti mieste. Žemėlapį galite naršyti ir be interneto.',
  ],
  'Could not open the game. Check your connection and try again.': [
    'Не удалось открыть игру. Проверьте подключение и попробуйте ещё раз.',
    'Nepavyko atverti žaidimo. Patikrinkite ryšį ir bandykite dar kartą.',
  ],
  'The game stopped. Please rejoin the city.': ['Игра остановилась. Войдите в город снова.', 'Žaidimas sustojo. Vėl prisijunkite prie miesto.'],
  'Connection lost. Check your network and join again.': [
    'Связь прервалась. Проверьте подключение и войдите снова.',
    'Ryšys nutrūko. Patikrinkite ryšį ir prisijunkite iš naujo.',
  ],
  'Could not connect. Try again when you are online.': [
    'Не удалось подключиться. Подключитесь к интернету и попробуйте ещё раз.',
    'Nepavyko prisijungti. Prisijunkite prie interneto ir bandykite dar kartą.',
  ],
};

export function viewerText(english) {
  return Object.hasOwn(VIEWER_TEXT, english) ? t(...VIEWER_TEXT[english]) : english;
}

updateDocument();
