/** Kid-safe Spanish (Chile) word lists by theme. Uppercase, accents allowed (normalized for guessing). */
export const THEMES = {
  animales: { label: '🐾 Animales', words: ['PERRO', 'GATO', 'JIRAFA', 'ELEFANTE', 'PINGÜINO', 'TORTUGA', 'CONEJO', 'DELFÍN', 'MARIPOSA', 'CABALLO', 'BALLENA', 'CANGURO', 'PANDA', 'LORO', 'CÓNDOR', 'PUDÚ', 'LLAMA', 'HUEMUL', 'ARDILLA', 'PULPO', 'CAMALEÓN', 'HÁMSTER', 'ZORRO', 'BÚHO', 'ABEJA'] },
  comida: { label: '🍎 Comida', words: ['MANZANA', 'PLÁTANO', 'SANDÍA', 'EMPANADA', 'SOPAIPILLA', 'HUMITA', 'PANQUEQUE', 'HELADO', 'GALLETA', 'PIZZA', 'FRUTILLA', 'CHOCLO', 'QUESO', 'MANJAR', 'ALFAJOR', 'NARANJA', 'TOMATE', 'ZANAHORIA', 'CEREZA', 'PALTA', 'LECHE', 'KUCHEN', 'TOSTADA', 'YOGUR'] },
  juegos: { label: '🪁 Juegos', words: ['PELOTA', 'VOLANTÍN', 'TROMPO', 'BICICLETA', 'MUÑECA', 'ROMPECABEZAS', 'COLUMPIO', 'RESBALÍN', 'BOLITAS', 'PATINETA', 'CORDEL', 'DOMINÓ', 'DADOS', 'PIÑATA', 'BURBUJAS', 'CARTAS', 'TAMBOR', 'GLOBO', 'PALETA', 'YOYÓ', 'ESCONDIDAS', 'PINTURA'] },
  colores: { label: '🎨 Colores', words: ['ROJO', 'AZUL', 'VERDE', 'AMARILLO', 'NARANJO', 'MORADO', 'ROSADO', 'CELESTE', 'BLANCO', 'NEGRO', 'CAFÉ', 'GRIS', 'DORADO', 'PLATEADO', 'TURQUESA', 'LILA', 'FUCSIA', 'BURDEO', 'CALIPSO', 'BEIGE'] },
  naturaleza: { label: '🌳 Naturaleza', words: ['ÁRBOL', 'VOLCÁN', 'MONTAÑA', 'ARCOÍRIS', 'NUBE', 'ESTRELLA', 'PLANETA', 'OCÉANO', 'DESIERTO', 'CORDILLERA', 'BOSQUE', 'FLOR', 'LLUVIA', 'NIEVE', 'TRUENO', 'LAGO', 'PLAYA', 'CASCADA', 'LUNA', 'GLACIAR', 'SEMILLA', 'HOJA'] },
} as const;

export type ThemeId = keyof typeof THEMES;
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
