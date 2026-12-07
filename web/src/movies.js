export const EVENT = {
  name: 'Cine Navideño – Familia Fiallo Vargas',
  place: 'Azotea Familia Fiallo Vargas',
  dateLabel: 'sábado 19 de diciembre de 2026',
  timeLabel: '6:30 PM',
  startsAt: '2026-12-19T18:30:00-04:00', // America/Santo_Domingo (UTC-4, sin horario de verano)
};

const yt = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q + ' official trailer')}`;

export const MOVIES = [
  { id: 'home-alone', original: 'Home Alone', es: 'Mi pobre angelito', year: 1990, minutes: 103, genre: 'Comedia familiar',
    desc: 'Un niño de ocho años se queda solo en casa en plena Navidad y tiene que defender su hogar con muchísimo ingenio.', trailer: yt('Home Alone 1990') },
  { id: 'polar-express', original: 'The Polar Express', es: 'El expreso polar', year: 2004, minutes: 100, genre: 'Animación · Aventura',
    desc: 'Un niño que duda de la magia navideña sube a un tren misterioso con rumbo al Polo Norte.', trailer: yt('The Polar Express 2004') },
  { id: 'rise-guardians', original: 'Rise of the Guardians', es: 'El origen de los guardianes', year: 2012, minutes: 97, genre: 'Animación · Fantasía',
    desc: 'Santa, el Conejo de Pascua, el Hada de los Dientes y otros héroes se unen para proteger la imaginación de los niños.', trailer: yt('Rise of the Guardians 2012') },
  { id: 'princess-switch', original: 'The Princess Switch', es: 'Intercambio de princesas', year: 2018, minutes: 101, genre: 'Comedia romántica',
    desc: 'Una repostera y una duquesa idénticas deciden cambiar de vida durante unos días muy navideños.', trailer: yt('The Princess Switch 2018') },
  { id: 'grinch', original: 'The Grinch (animada)', es: 'El Grinch', year: 2018, minutes: 86, genre: 'Animación · Comedia',
    desc: 'El gruñón más famoso de Villaquién planea arruinar la Navidad, pero no cuenta con la alegría de los vecinos.', trailer: yt('The Grinch 2018 animated') },
  { id: 'jingle-all-the-way', original: 'Jingle All the Way', es: 'El regalo prometido', year: 1996, minutes: 89, genre: 'Comedia familiar',
    desc: 'Un papá hará lo que sea para conseguir el juguete más codiciado de la temporada en la víspera de Navidad.', trailer: yt('Jingle All the Way 1996') },
  { id: 'christmas-chronicles', original: 'The Christmas Chronicles', es: 'Crónicas de Navidad', year: 2018, minutes: 104, genre: 'Aventura · Familia',
    desc: 'Dos hermanos intentan atrapar a Santa en Nochebuena y terminan viviendo una aventura inolvidable.', trailer: yt('The Christmas Chronicles 2018') },
  { id: 'klaus', original: 'Klaus', es: 'Klaus', year: 2019, minutes: 96, genre: 'Animación · Aventura',
    desc: 'Un cartero malcriado y un misterioso juguetero levantan, sin querer, una tradición que cambiará un pueblo helado.', trailer: yt('Klaus 2019') },
  { id: 'arthur-christmas', original: 'Arthur Christmas', es: 'Operación regalo', year: 2011, minutes: 97, genre: 'Animación · Comedia',
    desc: 'Cuando un regalo se queda sin entregar, Arturo, el hijo menor de Santa, sale a salvar la Navidad.', trailer: yt('Arthur Christmas 2011') },
  { id: 'santa-clause', original: 'The Santa Clause', es: 'Santa Cláusula', year: 1994, minutes: 97, genre: 'Comedia · Fantasía',
    desc: 'Un papá cualquiera acepta, sin saberlo, un trabajo muy especial que lo cambia todo en Nochebuena.', trailer: yt('The Santa Clause 1994') },
];
export const BY_ID = Object.fromEntries(MOVIES.map((m) => [m.id, m]));
export const poster = (id) => `/posters/${id}.webp`;

export const SHARE_MESSAGE = (url) =>
  `🎄🎬 ¡Vamos a elegir nuestra película navideña!\n\nCine Navideño – Familia Fiallo Vargas.\n\n📅 Sábado 19 de diciembre de 2026.\n🕡 6:30 PM.\n📍 Azotea Familia Fiallo Vargas.\n\nEntra al enlace, coloca tu nombre y vota por tu película favorita.\n\n¡La película con más votos será nuestra elección para esa noche!\n\n${url}`;
