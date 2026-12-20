/**
 * Built-in, kid-safe content banks (Spanish, Chile). Games never use free text from kids,
 * so moderation stays trivial. Everything is generic: no brands or copyrighted characters.
 */

/** "¿Quién soy?": things you can guess with yes/no questions. */
export const WHO_AM_I = [
  // animales
  'Perro', 'Gato', 'León', 'Jirafa', 'Elefante', 'Pingüino', 'Delfín', 'Tiburón', 'Mono', 'Tortuga', 'Conejo', 'Caballo', 'Vaca', 'Pulpo', 'Cocodrilo',
  'Búho', 'Mariposa', 'Abeja', 'Cóndor', 'Llama', 'Canguro', 'Panda', 'Koala', 'Rana', 'Serpiente', 'Ballena', 'Pollito', 'Dinosaurio', 'Hormiga', 'Zorro',
  // comidas
  'Pizza', 'Empanada', 'Helado', 'Completo', 'Sopaipilla', 'Plátano', 'Sandía', 'Hamburguesa', 'Palomitas', 'Torta', 'Manzana', 'Huevo', 'Pan', 'Queso', 'Chocolate',
  // objetos
  'Lápiz', 'Mochila', 'Pelota', 'Bicicleta', 'Paraguas', 'Reloj', 'Cama', 'Celular', 'Guitarra', 'Cohete', 'Avión', 'Tren', 'Escoba', 'Tijeras', 'Linterna',
  'Zapatilla', 'Sombrero', 'Cepillo de dientes', 'Globo', 'Llave',
  // personajes genéricos y oficios
  'Pirata', 'Astronauta', 'Robot', 'Bombero', 'Doctora', 'Mago', 'Princesa', 'Superhéroe', 'Dragón', 'Fantasma', 'Sirena', 'Payaso', 'Chef', 'Profesora', 'Futbolista',
  'Detective', 'Vampiro', 'Hada', 'Extraterrestre', 'Ninja',
] as const;

/** "¡No lo digas!": everyday words that are easy to make someone say. */
export const FORBIDDEN = [
  'Sí', 'No', 'Hola', 'Chao', 'Gracias', 'Bueno', 'Ya', 'Qué', 'Yo', 'Tú', 'Mamá', 'Papá', 'Casa', 'Perro', 'Gato', 'Rojo', 'Azul', 'Verde', 'Uno', 'Dos',
  'Tres', 'Cinco', 'Diez', 'Agua', 'Pizza', 'Helado', 'Colegio', 'Juego', 'Jugar', 'Comer', 'Dormir', 'Hoy', 'Mañana', 'Lunes', 'Sábado', 'Domingo', 'Bien',
  'Mal', 'Grande', 'Chico', 'Amigo', 'Nombre', 'Años', 'Color', 'Pelota', 'Fútbol', 'Celular', 'Tele', 'Video', 'Música', 'Perdón', 'Oye', 'Cómo', 'Dónde',
  'Porque', 'Nada', 'Todo', 'Muy', 'Genial', 'Bacán', 'Hambre', 'Sueño', 'Sol', 'Lluvia', 'Navidad', 'Cumpleaños', 'Chocolate', 'Ok', 'Claro', 'Obvio',
] as const;

/** "Mímica": things that are fun to act. */
export const MIME = [
  'Nadar', 'Bailar', 'Cocinar', 'Dormir', 'Cepillarse los dientes', 'Andar en bici', 'Jugar fútbol', 'Pescar', 'Volar como pájaro', 'Manejar un auto', 'Comer tallarines',
  'Tocar guitarra', 'Tocar batería', 'Llorar', 'Reír', 'Estornudar', 'Bostezar', 'Saltar la cuerda', 'Patinar', 'Escalar', 'Surfear', 'Hacer un muñeco de nieve',
  'Pintar', 'Leer un libro', 'Tomar una foto', 'Lavar ropa', 'Barrer', 'Regar plantas', 'Pasear al perro', 'Ser un gato', 'Ser un mono', 'Ser un elefante', 'Ser un pingüino',
  'Ser un canguro', 'Ser una gallina', 'Ser un dinosaurio', 'Ser un robot', 'Ser un zombi', 'Ser un pirata', 'Ser un astronauta', 'Ser un mago', 'Ser un superhéroe',
  'Ser un bombero', 'Ser un chef', 'Ser un árbol', 'Comer helado', 'Inflar un globo', 'Abrir un regalo', 'Hablar por teléfono', 'Jugar videojuegos', 'Peinarse',
  'Hacer ejercicio', 'Lanzar una pelota', 'Remar', 'Esquiar', 'Hacer yoga', 'Tener frío', 'Tener calor', 'Tener miedo', 'Estar enojado', 'Estar feliz', 'Cantar en un concierto',
  'Pelar un plátano', 'Atrapar una mosca', 'Montar a caballo', 'Bucear', 'Hacer magia', 'Hornear una torta',
] as const;

export interface EmojiPuzzle {
  e: string;
  a: string;
  d: [string, string, string];
}

/** "Adivina el emoji": generic phrases, animals, foods and places. */
export const EMOJI_PUZZLES: EmojiPuzzle[] = [
  { e: '🌧️🌈', a: 'Arcoíris', d: ['Tormenta', 'Nube', 'Paraguas'] },
  { e: '🐝🍯', a: 'Miel', d: ['Flor', 'Avispa', 'Mermelada'] },
  { e: '⭐🌊', a: 'Estrella de mar', d: ['Playa', 'Noche', 'Medusa'] },
  { e: '🌽💥', a: 'Palomitas', d: ['Choclo', 'Fuegos artificiales', 'Granja'] },
  { e: '☀️🌻', a: 'Girasol', d: ['Verano', 'Margarita', 'Jardín'] },
  { e: '🐟🍚🥢', a: 'Sushi', d: ['Pescado frito', 'Arroz con leche', 'Sopa'] },
  { e: '🎂🕯️🎉', a: 'Cumpleaños', d: ['Navidad', 'Año nuevo', 'Boda'] },
  { e: '🎄🎅🎁', a: 'Navidad', d: ['Cumpleaños', 'Halloween', 'Pascua'] },
  { e: '🐰🥚🍫', a: 'Pascua de Resurrección', d: ['Navidad', 'Granja', 'Desayuno'] },
  { e: '🎃👻🍬', a: 'Halloween', d: ['Otoño', 'Cumpleaños', 'Carnaval'] },
  { e: '❄️⛄', a: 'Muñeco de nieve', d: ['Iglú', 'Invierno', 'Helado'] },
  { e: '🔥🚒', a: 'Bomberos', d: ['Ambulancia', 'Volcán', 'Asado'] },
  { e: '🌙⭐😴', a: 'Noche', d: ['Siesta', 'Espacio', 'Pijama'] },
  { e: '🚀🌕', a: 'Viaje a la Luna', d: ['Avión', 'Satélite', 'Eclipse'] },
  { e: '🦷🪥', a: 'Lavarse los dientes', d: ['Dentista', 'Sonrisa', 'Pasta'] },
  { e: '🐶🏠', a: 'Casa del perro', d: ['Veterinario', 'Mascota', 'Jardín'] },
  { e: '🍕❤️', a: 'Amo la pizza', d: ['Pizzería', 'Tomate', 'Cena'] },
  { e: '🌋🔥', a: 'Volcán', d: ['Montaña', 'Fogata', 'Desierto'] },
  { e: '🏖️☀️🍦', a: 'Vacaciones de verano', d: ['Invierno', 'Colegio', 'Lluvia'] },
  { e: '🐄🥛', a: 'Leche', d: ['Queso', 'Granja', 'Yogur'] },
  { e: '🍎👩‍🏫', a: 'Profesora', d: ['Doctora', 'Frutería', 'Cocinera'] },
  { e: '📚🎒✏️', a: 'Colegio', d: ['Biblioteca', 'Oficina', 'Vacaciones'] },
  { e: '🌊🏄', a: 'Surf', d: ['Natación', 'Pesca', 'Barco'] },
  { e: '⚽🥅', a: 'Gol', d: ['Básquetbol', 'Tenis', 'Árbitro'] },
  { e: '🎤🎶', a: 'Cantar', d: ['Bailar', 'Escuchar', 'Gritar'] },
  { e: '🐸👑', a: 'Rana príncipe', d: ['Sapo', 'Reina', 'Laguna'] },
  { e: '🌳🏠🐦', a: 'Casa del árbol', d: ['Nido', 'Bosque', 'Parque'] },
  { e: '🍌🐒', a: 'Mono comiendo plátano', d: ['Selva', 'Frutería', 'Zoológico'] },
  { e: '🐧❄️', a: 'Pingüino', d: ['Oso polar', 'Foca', 'Iglú'] },
  { e: '🦁👑', a: 'Rey de la selva', d: ['Tigre', 'Circo', 'Castillo'] },
  { e: '🌧️☂️', a: 'Paraguas', d: ['Botas', 'Nube', 'Charco'] },
  { e: '⏰😴', a: 'Despertador', d: ['Siesta', 'Reloj', 'Cama'] },
  { e: '🍫🥛', a: 'Leche con chocolate', d: ['Helado', 'Torta', 'Café'] },
  { e: '🥚🐣', a: 'Pollito', d: ['Huevo frito', 'Gallina', 'Nido'] },
  { e: '🌍♻️', a: 'Reciclar', d: ['Viajar', 'Mapa', 'Planeta'] },
  { e: '🧊🐻‍❄️', a: 'Oso polar', d: ['Pingüino', 'Hielo', 'Foca'] },
  { e: '🦖🦴', a: 'Fósil de dinosaurio', d: ['Perro', 'Museo', 'Esqueleto'] },
  { e: '🎈🎈🏠', a: 'Casa con globos', d: ['Fiesta', 'Mudanza', 'Avión'] },
  { e: '🐌🏠', a: 'Caracol', d: ['Tortuga', 'Babosa', 'Jardín'] },
  { e: '🍓🍰', a: 'Torta de frutilla', d: ['Ensalada de frutas', 'Mermelada', 'Helado'] },
  { e: '🌮🌶️', a: 'Taco', d: ['Empanada', 'Burrito', 'Nachos'] },
  { e: '🥟🇨🇱', a: 'Empanada', d: ['Sopaipilla', 'Completo', 'Pastel de choclo'] },
  { e: '🗿🏝️', a: 'Isla de Pascua', d: ['Valparaíso', 'Patagonia', 'Atacama'] },
  { e: '🏔️🐧🧊', a: 'Antártica', d: ['Patagonia', 'Atacama', 'Santiago'] },
  { e: '🌵☀️🏜️', a: 'Desierto', d: ['Bosque', 'Playa', 'Montaña'] },
  { e: '🐠🪸🌊', a: 'Arrecife de coral', d: ['Acuario', 'Río', 'Lago'] },
  { e: '🛸👽', a: 'Extraterrestre', d: ['Astronauta', 'Robot', 'Planeta'] },
  { e: '🧙‍♂️🪄', a: 'Mago', d: ['Hada', 'Bruja', 'Rey'] },
  { e: '🏴‍☠️💰', a: 'Tesoro pirata', d: ['Banco', 'Barco', 'Isla'] },
  { e: '🦸⚡', a: 'Superpoder', d: ['Electricidad', 'Tormenta', 'Rayo de sol'] },
  { e: '🐝🌸', a: 'Polinizar', d: ['Primavera', 'Jardín', 'Picadura'] },
  { e: '🌜🐺', a: 'Lobo aullando', d: ['Perro', 'Noche', 'Zorro'] },
  { e: '🍿🎬', a: 'Ir al cine', d: ['Teatro', 'Circo', 'Concierto'] },
  { e: '🎮🏆', a: 'Ganar la partida', d: ['Perder', 'Pausa', 'Control'] },
  { e: '🧁🎀', a: 'Cupcake', d: ['Regalo', 'Galleta', 'Torta'] },
  { e: '🐢🏁', a: 'Tortuga ganadora', d: ['Carrera de autos', 'Liebre', 'Meta'] },
  { e: '🌬️🍃', a: 'Viento', d: ['Otoño', 'Árbol', 'Hoja'] },
  { e: '⚡🌩️', a: 'Tormenta eléctrica', d: ['Nube', 'Lluvia', 'Arcoíris'] },
  { e: '🌅🐓', a: 'Amanecer', d: ['Atardecer', 'Granja', 'Mediodía'] },
  { e: '🦉📚', a: 'Búho sabio', d: ['Biblioteca', 'Noche', 'Profesor'] },
  { e: '🍉🔪', a: 'Cortar sandía', d: ['Ensalada', 'Picnic', 'Verano'] },
  { e: '🚂🛤️', a: 'Tren', d: ['Metro', 'Bus', 'Avión'] },
  { e: '🎪🤹', a: 'Circo', d: ['Parque', 'Teatro', 'Fiesta'] },
  { e: '🛏️📖', a: 'Cuento antes de dormir', d: ['Tarea', 'Biblioteca', 'Siesta'] },
  { e: '🧽🫧', a: 'Lavar', d: ['Bañarse', 'Burbujas', 'Cocina'] },
];

export interface TriviaQ {
  q: string;
  o: [string, string, string, string];
  /** Index of the right option in `o` (options are shuffled when asked). */
  c: 0 | 1 | 2 | 3;
  cat: '🎮' | '🐾' | '🔬' | '🇨🇱' | '🌎';
}

/** "Trivia gamer y curiosidades". */
export const TRIVIA: TriviaQ[] = [
  // videojuegos en general (sin marcas)
  { cat: '🎮', q: '¿Qué significa "GG" al final de una partida?', o: ['Buen juego', 'Gané gané', 'Gran golpe', 'Gira y gira'], c: 0 },
  { cat: '🎮', q: '¿Qué suele darte un "power-up"?', o: ['Una habilidad especial', 'Un castigo', 'Hambre', 'Menos vidas'], c: 0 },
  { cat: '🎮', q: '¿Qué es un "jefe final"?', o: ['Un enemigo muy difícil al final', 'El dueño del juego', 'Un tutorial', 'Un amigo'], c: 0 },
  { cat: '🎮', q: '¿Qué es un "NPC"?', o: ['Un personaje que no controla un jugador', 'Un tipo de control', 'Un mapa', 'Un truco'], c: 0 },
  { cat: '🎮', q: 'En muchos juegos, ¿qué muestra la barra roja o verde?', o: ['La vida', 'La música', 'El idioma', 'La hora'], c: 0 },
  { cat: '🎮', q: '¿Qué es un "checkpoint"?', o: ['Un punto donde se guarda tu avance', 'Una trampa', 'Una tienda', 'Un enemigo'], c: 0 },
  { cat: '🎮', q: '¿Qué significa "AFK"?', o: ['Lejos del teclado', 'Ataque fuerte', 'Amigo fiel', 'Avanza rápido'], c: 0 },
  { cat: '🎮', q: '¿Cómo se le dice al personaje que te representa en un juego?', o: ['Avatar', 'Pixel', 'Servidor', 'Lag'], c: 0 },
  { cat: '🎮', q: '¿Qué es el "lag"?', o: ['Cuando el juego va con retraso', 'Un arma', 'Un nivel secreto', 'Una moneda'], c: 0 },
  { cat: '🎮', q: '¿Qué es un "speedrun"?', o: ['Terminar un juego lo más rápido posible', 'Correr en la vida real', 'Un auto', 'Un baile'], c: 0 },
  { cat: '🎮', q: 'Los juegos de "pixel art" se ven…', o: ['Con cuadraditos', 'Como fotos reales', 'En blanco total', 'Sin colores'], c: 0 },
  { cat: '🎮', q: '¿Qué es un "multijugador"?', o: ['Jugar con otras personas', 'Jugar solo', 'Un control', 'Un tipo de pantalla'], c: 0 },
  { cat: '🎮', q: 'Para cuidarte jugando en línea, ¿qué NO debes compartir?', o: ['Tu dirección y claves', 'Tu color favorito', 'Que te gustó el juego', 'Un "GG"'], c: 0 },
  // animales
  { cat: '🐾', q: '¿Cuál es el animal terrestre más grande?', o: ['Elefante', 'Jirafa', 'Rinoceronte', 'Hipopótamo'], c: 0 },
  { cat: '🐾', q: '¿Cuántas patas tiene una araña?', o: ['8', '6', '10', '4'], c: 0 },
  { cat: '🐾', q: '¿Qué animal es el más rápido en tierra?', o: ['Guepardo', 'Caballo', 'León', 'Avestruz'], c: 0 },
  { cat: '🐾', q: '¿Las ballenas son…?', o: ['Mamíferos', 'Peces', 'Reptiles', 'Anfibios'], c: 0 },
  { cat: '🐾', q: '¿Qué come principalmente un panda?', o: ['Bambú', 'Pescado', 'Carne', 'Manzanas'], c: 0 },
  { cat: '🐾', q: '¿Cuántos corazones tiene un pulpo?', o: ['3', '1', '2', '8'], c: 0 },
  { cat: '🐾', q: '¿Qué animal puede cambiar de color para camuflarse?', o: ['Camaleón', 'Perro', 'Pato', 'Oveja'], c: 0 },
  { cat: '🐾', q: '¿Dónde vive un canguro bebé?', o: ['En la bolsa de su mamá', 'En una cueva', 'En un árbol', 'En la arena'], c: 0 },
  { cat: '🐾', q: '¿Qué animal duerme colgado de cabeza?', o: ['Murciélago', 'Búho', 'Mono', 'Loro'], c: 0 },
  { cat: '🐾', q: '¿Qué ave no puede volar?', o: ['Pingüino', 'Gaviota', 'Paloma', 'Cóndor'], c: 0 },
  { cat: '🐾', q: '¿Cómo respiran los peces?', o: ['Con branquias', 'Con pulmones', 'Por la piel', 'No respiran'], c: 0 },
  { cat: '🐾', q: '¿Qué animal tiene el cuello más largo?', o: ['Jirafa', 'Avestruz', 'Llama', 'Cisne'], c: 0 },
  { cat: '🐾', q: '¿Qué producen las abejas?', o: ['Miel', 'Leche', 'Seda', 'Lana'], c: 0 },
  { cat: '🐾', q: 'Una oruga se convierte en…', o: ['Mariposa', 'Araña', 'Abeja', 'Escarabajo'], c: 0 },
  // ciencia simple
  { cat: '🔬', q: '¿Cuál es el planeta más cercano al Sol?', o: ['Mercurio', 'Venus', 'Tierra', 'Marte'], c: 0 },
  { cat: '🔬', q: '¿Qué planeta es conocido como el planeta rojo?', o: ['Marte', 'Júpiter', 'Saturno', 'Neptuno'], c: 0 },
  { cat: '🔬', q: '¿A qué temperatura hierve el agua (a nivel del mar)?', o: ['100 °C', '50 °C', '0 °C', '200 °C'], c: 0 },
  { cat: '🔬', q: '¿Qué necesitan las plantas para hacer su alimento?', o: ['Luz del sol', 'Chocolate', 'Ruido', 'Oscuridad total'], c: 0 },
  { cat: '🔬', q: '¿Cuál es el planeta más grande del sistema solar?', o: ['Júpiter', 'Tierra', 'Marte', 'Venus'], c: 0 },
  { cat: '🔬', q: '¿Cuántos huesos tiene aproximadamente un adulto?', o: ['206', '50', '1.000', '12'], c: 0 },
  { cat: '🔬', q: '¿Qué órgano bombea la sangre?', o: ['Corazón', 'Pulmón', 'Estómago', 'Cerebro'], c: 0 },
  { cat: '🔬', q: 'El agua congelada se llama…', o: ['Hielo', 'Vapor', 'Lluvia', 'Niebla'], c: 0 },
  { cat: '🔬', q: '¿Qué gas respiramos para vivir?', o: ['Oxígeno', 'Humo', 'Helio', 'Ninguno'], c: 0 },
  { cat: '🔬', q: '¿Qué es la Luna?', o: ['Un satélite de la Tierra', 'Una estrella', 'Un planeta', 'Un cometa'], c: 0 },
  { cat: '🔬', q: '¿Cuántos colores tiene el arcoíris?', o: ['7', '3', '5', '10'], c: 0 },
  { cat: '🔬', q: 'Un imán atrae…', o: ['El hierro', 'La madera', 'El plástico', 'El papel'], c: 0 },
  { cat: '🔬', q: '¿Qué estrella nos da luz de día?', o: ['El Sol', 'La Luna', 'Venus', 'La Estrella Polar'], c: 0 },
  { cat: '🔬', q: '¿Cuántos días tiene un año normal?', o: ['365', '300', '100', '400'], c: 0 },
  // Chile
  { cat: '🇨🇱', q: '¿Cuál es la capital de Chile?', o: ['Santiago', 'Valparaíso', 'Concepción', 'Arica'], c: 0 },
  { cat: '🇨🇱', q: '¿Dónde están los moái?', o: ['Isla de Pascua', 'Chiloé', 'Atacama', 'Punta Arenas'], c: 0 },
  { cat: '🇨🇱', q: '¿Cuál es el baile nacional de Chile?', o: ['La cueca', 'El tango', 'La salsa', 'La cumbia'], c: 0 },
  { cat: '🇨🇱', q: '¿Cuál es la flor nacional de Chile?', o: ['Copihue', 'Rosa', 'Tulipán', 'Girasol'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué desierto chileno es uno de los más secos del mundo?', o: ['Atacama', 'Sahara', 'Gobi', 'Kalahari'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué cordillera recorre Chile?', o: ['Los Andes', 'Los Alpes', 'El Himalaya', 'Los Pirineos'], c: 0 },
  { cat: '🇨🇱', q: '¿Cuántas estrellas tiene la bandera de Chile?', o: ['1', '2', '5', '0'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué se celebra el 18 de septiembre?', o: ['Fiestas Patrias', 'Navidad', 'Año Nuevo', 'Halloween'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué poeta chilena ganó el Premio Nobel en 1945?', o: ['Gabriela Mistral', 'Violeta Parra', 'Isabel Allende', 'Marcela Paz'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué ave aparece en el escudo de Chile?', o: ['Cóndor', 'Águila', 'Loro', 'Pingüino'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué ciudad es famosa por sus cerros y ascensores?', o: ['Valparaíso', 'Temuco', 'Iquique', 'Rancagua'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué océano baña las costas de Chile?', o: ['Pacífico', 'Atlántico', 'Índico', 'Ártico'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué parque de la Patagonia es famoso por sus torres de roca?', o: ['Torres del Paine', 'Lauca', 'Conguillío', 'Pan de Azúcar'], c: 0 },
  { cat: '🇨🇱', q: '¿Qué otro animal aparece en el escudo junto al cóndor?', o: ['Huemul', 'Puma', 'Zorro', 'Llama'], c: 0 },
  // mundo
  { cat: '🌎', q: '¿Cuál es el océano más grande?', o: ['Pacífico', 'Atlántico', 'Índico', 'Ártico'], c: 0 },
  { cat: '🌎', q: '¿Cuántos continentes hay?', o: ['7', '3', '10', '5'], c: 0 },
  { cat: '🌎', q: '¿En qué país están las pirámides de Giza?', o: ['Egipto', 'México', 'Perú', 'China'], c: 0 },
  { cat: '🌎', q: '¿Cuál es la montaña más alta del mundo?', o: ['Everest', 'Aconcagua', 'Kilimanjaro', 'Fuji'], c: 0 },
  { cat: '🌎', q: '¿Cuál es el río más caudaloso del mundo?', o: ['Amazonas', 'Nilo', 'Danubio', 'Biobío'], c: 0 },
  { cat: '🌎', q: '¿Qué idioma se habla en Brasil?', o: ['Portugués', 'Español', 'Inglés', 'Francés'], c: 0 },
  { cat: '🌎', q: '¿Dónde viven los canguros en libertad?', o: ['Australia', 'África', 'Chile', 'Canadá'], c: 0 },
  { cat: '🌎', q: '¿Cuál es la montaña más alta de América?', o: ['Aconcagua', 'Everest', 'Ojos del Salado', 'Montblanc'], c: 0 },
];

/** "Ruleta de retos": silly, safe, doable sitting in front of a camera. */
export const CHALLENGES = [
  'Haz tu mejor cara de pez 🐟', 'Imita a un robot por 10 segundos 🤖', 'Di un trabalenguas: "Tres tristes tigres tragaban trigo" 👅', 'Canta el coro de tu canción favorita 🎤',
  'Haz la risa más malvada que puedas 😈', 'Imita a un gato pidiendo comida 🐱', 'Baila 10 segundos sin música 💃', 'Habla como pirata hasta tu próximo turno 🏴‍☠️',
  'Pon la cara más chistosa que puedas 🤪', 'Imita a tu animal favorito 🐾', 'Cuenta un chiste 😂', 'Di el abecedario lo más rápido que puedas 🔤', 'Haz 5 sentadillas 🏋️',
  'Toca tu nariz con la lengua (¡o inténtalo!) 👅', 'Habla como robot por 15 segundos 🤖', 'Haz como si fueras un dinosaurio 🦖', 'Imita a un mono 🐒', 'Haz el sonido de 3 animales 🐮',
  'Di tu nombre al revés 🔁', 'Haz una pose de superhéroe 🦸', 'Habla con voz de bebé 10 segundos 👶', 'Muestra algo azul que tengas cerca 🔵', 'Muestra tu peluche o juguete favorito 🧸',
  'Haz una cara de sorpresa gigante 😱', 'Inventa un saludo secreto con las manos 👋', 'Haz como si estuvieras en cámara lenta 🐢', 'Cuenta hasta 10 en otro idioma 🌎',
  'Imita a un pingüino caminando 🐧', 'Di 3 cosas que te hagan feliz 😊', 'Haz una pirueta (con cuidado) 🌀', 'Silba una canción 🎶', 'Haz bizco por 5 segundos 👀',
  'Di "pandi" con 5 voces distintas 🐼', 'Imita a una gallina 🐔', 'Haz un ruido de explosión con la boca 💥', 'Aplaude un ritmo y que los demás lo repitan 👏',
  'Di algo amable a cada amigo de la llamada 💛', 'Imita a un perro feliz 🐶', 'Haz que tu mano sea un títere y que hable 🧤', 'Equilibra algo en tu cabeza 5 segundos 🎩',
  'Haz tu mejor cara de enojado 😠 y luego ríete', 'Narra lo que haces como en un partido de fútbol ⚽', 'Mueve las orejas o las cejas 🤨', 'Inventa una palabra y explica qué significa 📖',
  'Haz como si comieras un limón muy ácido 🍋', 'Di "¡Soy un pingüino!" con acento de pirata 🐧', 'Muestra tu mejor paso de baile 🕺', 'Haz un ruido de cohete y despega 🚀',
  'Imita a un fantasma 👻', 'Di 5 frutas en 5 segundos 🍓', 'Haz una cara de sueño y bosteza 🥱', 'Canta "Cumpleaños feliz" con voz de ópera 🎂', 'Imita a un mago haciendo un truco 🪄',
  'Haz una mueca y mantenla 5 segundos 😝', 'Di algo bonito de ti 🌟', 'Imita a un elefante con el brazo como trompa 🐘', 'Rapea una frase sobre tu desayuno 🎧',
  'Haz como si estuvieras en una montaña rusa 🎢', 'Imita a un cangrejo caminando de lado 🦀', 'Quédate como estatua 10 segundos 🗿',
] as const;

/** "Basta / Tutti frutti". */
export const BASTA_CATEGORIES = [
  'Animal', 'Fruta o verdura', 'Nombre', 'País', 'Color', 'Comida', 'Cosa de la casa', 'Juguete', 'Deporte', 'Profesión', 'Algo que vuela', 'Algo del colegio',
  'Parte del cuerpo', 'Ciudad', 'Algo frío', 'Algo de una fiesta', 'Personaje de cuento', 'Instrumento musical', 'Medio de transporte', 'Ropa',
] as const;

export const BASTA_LETTERS = 'ABCDEFGHIJLMNOPRSTV'.split('');

/** Rock–paper–scissors. */
export const RPS = { piedra: '✊', papel: '✋', tijera: '✌️' } as const;
export type RpsChoice = keyof typeof RPS;
