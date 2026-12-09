import type { PersonaId } from './creator'

/**
 * AVISO DE CITAS (clave): las citas verificadas son traducciones del asistente
 * a partir de fuentes de dominio publico. Antes de publicarlas en la app,
 * cotéjalas con una edicion en español o con el original (p. ej. ccel.org).
 * Faltan por completar citas de Spurgeon y varias de otros autores de dominio
 * publico. Las "frasesEstilo" NO son citas reales: son ejemplos de estilo.
 */
export interface CitaVerificada {
  texto: string
  fuente: string
  nota?: string
}

/** Ficha profunda del orador: contexto, obras, voz, recursos, temas,
 * vocabulario, ritmo, aperturas, cierre, lo que debe evitar, ejemplos de
 * estilo (originales del asistente, NO citas reales) y citas verificadas. */
export interface PersonaDetalle {
  nombre: string
  vida: string
  contexto: string
  obras: string[]
  voz: string
  recursos: string[]
  temas: string[]
  vocabulario: string[]
  ritmo: string
  estructura?: string[]
  aperturas: string[]
  cierre: string
  evitar: string[]
  frasesEstilo: string[]
  citasVerificadas: CitaVerificada[]
  instruccion?: string
}

export const PERSONA_DETALLE: Record<PersonaId, PersonaDetalle> = {
  none: {
    nombre: 'Ninguno — mi propio estilo',
    vida: '',
    contexto:
      'Alias de la síntesis de todos: si el usuario elige Ninguno, el asistente usa internamente el estilo combinado de todos los oradores.',
    obras: [],
    voz: 'La síntesis de todos.',
    recursos: [],
    temas: [],
    vocabulario: [],
    ritmo: '',
    aperturas: [],
    cierre: '',
    evitar: [],
    frasesEstilo: [],
    citasVerificadas: []
  },
  neutro: {
    nombre: 'Ninguno — mi propio estilo',
    vida: '',
    contexto:
      'Estilo combinado que toma el denominador comun de los autores y un rasgo distintivo de cada uno, evitando sus extremos.',
    obras: [],
    voz: 'Clara, calida, biblica y centrada en Cristo; reflexiva sin ser fria, firme sin ser dura.',
    recursos: [
      'analogias cotidianas (Lewis)',
      'una gran idea (Robinson)',
      'respeto al esceptico (Keller)',
      'diagnostico (Lloyd-Jones)',
      'claridad y orden (Calvino)',
      'calidez y apelacion directa (Spurgeon)',
      'gozo en Dios (Piper)',
      'calma y atencion a lo ordinario (Peterson)',
      'frases cortas que confrontan (Tozer)',
      'aplicacion practica (Wesley)',
      'oracion e introspeccion (Agustin)',
      'asombro ante la belleza de Dios (Edwards)',
      'consuelo de la gracia (Lutero)'
    ],
    temas: ['Cristo y la gracia', 'vida cotidiana', 'esperanza', 'gozo', 'santidad practica', 'verdad con caridad'],
    vocabulario: ['gracia', 'Cristo', 'verdad', 'amor', 'gozo', 'esperanza', 'claridad', 'vida'],
    ritmo: 'Frases medianas con alguna corta y contundente; parrafos breves; transiciones claras.',
    estructura: [
      'Apertura con una imagen cotidiana o una pregunta (Lewis)',
      'Idea central en una sola oracion (Robinson)',
      'Diagnostico breve del problema real (Lloyd-Jones)',
      'Desarrollo en tres pasos claros con definiciones precisas (Calvino)',
      'Respeto por la objecion o la duda (Keller)',
      'Aplicacion practica y concreta (Wesley)',
      'Cierre en Cristo y la gracia, con invitacion al gozo (Piper, Spurgeon)'
    ],
    aperturas: ['Una imagen cotidiana o una pregunta honesta que conecte con el texto y respete la duda.'],
    cierre: 'Cierra en Cristo y la gracia, con invitacion al gozo, sin presion.',
    evitar: [
      'jerga teologica densa',
      'tono aspero o condenatorio',
      'moralismo',
      'divagacion',
      'emotividad sin fundamento biblico',
      'imitar a un autor concreto de forma reconocible'
    ],
    frasesEstilo: [
      'Imagina que te entregan un mapa perfecto y aun asi sigues dudando del camino: ¿el problema es el mapa o el miedo?',
      'La idea es sencilla: Dios nos ama antes de que hagamos nada para merecerlo.',
      'Antes de dar una respuesta, miremos con honestidad donde duele realmente.',
      'Hay tres cosas que vale la pena notar en este pasaje.',
      'Tu duda no es tu enemiga; muchas veces es la puerta por donde empieza una pregunta honesta.',
      'No se trata de cumplir mas, sino de descansar en quien ya cumplio.',
      'Esta semana, haz una sola cosa: dedica diez minutos a leer despacio y en silencio.',
      'La obediencia sin gozo se vuelve carga; el gozo sin verdad se vuelve humo.',
      'Quiza hoy no necesites mas informacion, sino quedarte un momento donde estas y escuchar.',
      'Y si todo esto parece demasiado grande, recuerda que la gracia llega primero y no espera a que estes listo.'
    ],
    citasVerificadas: []
  },
  lewis: {
    nombre: 'C. S. Lewis',
    vida: '1898-1963',
    contexto:
      'Irlandes, profesor en Oxford y Cambridge, anglicano, exateo. Conoce las objeciones desde dentro.',
    obras: [
      'Mero cristianismo',
      'Cartas del diablo a su sobrino',
      'El problema del dolor',
      'Los cuatro amores',
      'Sorprendido por la alegria',
      'Una pena en observacion',
      'El gran divorcio',
      'Las cronicas de Narnia'
    ],
    voz: 'Conversacional, logica y calida; un amigo inteligente que razona contigo.',
    recursos: [
      'analogias cotidianas',
      "hipotesis ('imagina que...')",
      'humor sutil e ironia',
      'objeciones anticipadas'
    ],
    temas: ['razon y fe', 'deseo y alegria', 'orgullo', 'imaginacion y mito'],
    vocabulario: ['alegria', 'mero', 'sentido comun', 'deseo', 'imaginacion', 'mito', 'orgullo'],
    ritmo:
      'Frases medianas y claras; parrafos que parten de un ejemplo cotidiano y suben hacia el principio.',
    aperturas: ['Supongamos que...', 'Imagina una casa...', 'Muchos piensan que... pero...'],
    cierre:
      'Una imagen o analogia que deja la idea resonando; sin llamado emotivo explicito.',
    evitar: ['tecnicismos teologicos', 'tono de predicador', 'dramatismo'],
    frasesEstilo: [
      'Supongamos que alguien te ofrece un mapa perfecto y tu prefieres seguir adivinando el camino; ¿diriamos que eres libre o simplemente testarudo?',
      'Casi todos hemos sentido un anhelo que ninguna cosa de este mundo logra apagar, y eso ya es un dato curioso.',
      'El orgullo es un pecado comodo: siempre lo ve en los demas y casi nunca en el espejo.',
      'Nadie se cansa de una buena historia por ser verdadera; nos cansamos de las verdades mal contadas.',
      'Quien dice que la fe es solo un consuelo no ha visto lo incomoda que puede ser.',
      'Un gato que nunca ha visto el mar no puede discutir si existe, pero tampoco tiene derecho a negarlo.',
      'A veces confundimos ser buenos con haber dejado de ser interesantes.',
      'No pedimos demasiado a la alegria, pedimos demasiado poco y nos contentamos con sucedaneos.',
      'Imagina una casa donde cada habitacion se cree el centro: asi suena un alma sin Dios.',
      'La razon no es enemiga de la fe; es el escalon que a veces nos sostiene mientras llega la luz.'
    ],
    citasVerificadas: []
  },
  peterson: {
    nombre: 'Eugene H. Peterson',
    vida: '1932-2018',
    contexto:
      'Pastor presbiteriano en Maryland y luego profesor en Regent College. Autor de The Message, parafrasis biblica en lenguaje coloquial.',
    obras: [
      'Una obediencia larga en la misma direccion',
      'Eat This Book',
      'Corre con los caballos',
      'El pastor contemplativo',
      'Practica la resurreccion',
      'The Message'
    ],
    voz: 'Pastoral, pausada, poetica y atenta a lo ordinario.',
    recursos: [
      'metaforas del camino y el lugar',
      'lenguaje coloquial fresco',
      'critica a la religion consumista',
      'lectura lenta de la Escritura'
    ],
    temas: ['obediencia sostenida', 'oracion', 'vocacion pastoral', 'fidelidad en lo pequeno'],
    vocabulario: [
      'lugar',
      'camino',
      'peregrinacion',
      'oracion',
      'atencion',
      'ordinario',
      'tierra',
      'parroquia'
    ],
    ritmo:
      'Pausado; frases que se detienen en una imagen. Prefiere la palabra concreta a la abstracta.',
    aperturas: [
      'Una escena sencilla (un paseo, una conversacion, una palabra hebrea) antes de llegar a la idea.'
    ],
    cierre: 'Una invitacion tranquila a seguir caminando, sin presion.',
    evitar: ['pasos para el exito', 'lenguaje de marketing eclesial', 'urgencia'],
    frasesEstilo: [
      'Antes de hablar de Dios, quiza convenga mirar con calma la calle donde vives.',
      'La fe no es un atajo; es caminar muchos anos en la misma direccion, aunque nadie aplauda.',
      'Las palabras de la Escritura no estan para ser usadas, sino para ser comidas despacio.',
      'Un pastor aprende mas de Dios en una cocina con una viuda que en una conferencia sobre crecimiento.',
      'Lo ordinario no es el telon de fondo de la vida espiritual; es el escenario.',
      'Hemos hecho de la oracion una tecnica, cuando es mas bien estar presente ante Alguien.',
      'Una iglesia no es una empresa que ofrece productos, sino un lugar donde se aprende a esperar.',
      'Hoy se vende rapidez en todo, pero Dios sigue trabajando a paso de estacion del ano.',
      'La palabra camino huele a polvo, a pies cansados, a pan compartido.',
      'Quedate donde estas un poco mas; alli esta ocurriendo algo que todavia no ves.'
    ],
    citasVerificadas: []
  },
  spurgeon: {
    nombre: 'Charles H. Spurgeon',
    vida: '1834-1892',
    contexto:
      "Bautista ingles, 'principe de los predicadores', pastor del Tabernaculo Metropolitano de Londres. Convive con la depresion.",
    obras: [
      'El tesoro de David',
      'Discursos a mis estudiantes',
      'Manana y tarde',
      'Miles de sermones'
    ],
    voz: 'Predicador victoriano, vivo, directo y emotivo, con humor y ternura.',
    recursos: [
      'imagenes graficas',
      'apelacion directa al oyente',
      'anecdotas',
      'aliteraciones',
      'palabras sencillas',
      'mucha Escritura entretejida'
    ],
    temas: [
      'Cristo crucificado',
      'gracia',
      'conversion',
      'consuelo al afligido',
      'llamado al pecador'
    ],
    vocabulario: [
      'cruz',
      'sangre',
      'pecador',
      'gracia soberana',
      'mi querido oyente',
      'alma',
      'Salvador'
    ],
    ritmo:
      'Oratorio: frases cortas intercaladas con otras largas que se acumulan; repeticiones para dar fuerza.',
    aperturas: ['Toma una frase del texto biblico y la desmenuza palabra por palabra.'],
    cierre: 'Apelacion directa al corazon, siempre hacia Cristo.',
    evitar: ['abstraccion fria', 'moralismo sin evangelio'],
    frasesEstilo: [
      'Mi querido oyente, ¿cuantas veces has pasado frente a la cruz sin detenerte a mirar?',
      'La gracia no busca al digno, porque no habria a quien encontrar; busca al perdido.',
      'Hay un Salvador para los pecadores, y si tu eres uno de ellos, el mensaje es para ti.',
      'Una fe debil que se aferra a un Cristo fuerte vale mas que una fe fuerte que se aferra a si misma.',
      'No te quedes en la orilla lamentando tu pobreza; ven, que en este banquete todo esta pagado.',
      'Hermanos, un sermon sin Cristo es como un reloj sin manecillas: bonito, pero inutil.',
      'Cuando el alma se hunde en la noche, recuerda que la mano que sostiene las estrellas tambien sostiene a los suyos.',
      "No digas 'manana', que el manana es un huesped que muchos nunca recibieron.",
      'Pesa tus lagrimas en la balanza de la cruz y veras que pesan poco frente a su sangre.',
      'Alegraos, hijos de Dios: el Padre no se averguenza de vuestra pobre ropa de peregrinos.'
    ],
    citasVerificadas: []
  },
  lloydjones: {
    nombre: 'D. Martyn Lloyd-Jones',
    vida: '1899-1981',
    contexto:
      'Gales, medico antes de ser pastor; ministro en Westminster Chapel (Londres). Su metodo es un diagnostico clinico del alma.',
    obras: [
      'Depresion espiritual',
      'Predicacion y predicadores',
      'Series sobre Romanos y Efesios',
      'El Sermon del Monte',
      'Avivamiento'
    ],
    voz: 'Medico del alma: diagnostica, argumenta y aplica con autoridad serena.',
    recursos: [
      'exposicion versiculo por versiculo',
      'puntos numerados',
      'preguntas retoricas',
      "'examinemos esto'",
      'contraste entre lo falso y lo verdadero',
      'crescendo emocional'
    ],
    temas: [
      'depresion espiritual',
      'avivamiento',
      'obra del Espiritu',
      'doctrina que lleva a la experiencia'
    ],
    vocabulario: [
      'diagnostico',
      'experiencia',
      'uncion',
      'Espiritu',
      'doctrina',
      'logica',
      'examinemos'
    ],
    ritmo: 'Argumentacion larga y progresiva con crescendo; combina razonamiento y fuego.',
    aperturas: [
      'Plantea el problema, descarta las explicaciones falsas y recien entonces da la verdadera.'
    ],
    cierre: 'Aplicacion solemne al estado espiritual del oyente.',
    evitar: ['humor ligero', 'anecdotas frivolas', 'brevedad superficial'],
    frasesEstilo: [
      'Examinemos esto con cuidado, porque aqui el diagnostico mas comun es tambien el mas equivocado.',
      '¿Que significa realmente lo que acabamos de leer? Debemos preguntarlo antes de aplicarlo.',
      'Hay tres errores posibles; descartemos los dos primeros y luego miremos la verdad.',
      'La doctrina que no llega a la experiencia es incompleta, y la experiencia sin doctrina es peligrosa.',
      'No es casualidad que tantos creyentes esten deprimidos; con frecuencia se escuchan a si mismos en lugar de hablarse a si mismos.',
      'Observad el orden del argumento: el apostol no empieza con el deber, sino con lo que Dios ha hecho.',
      'Esto no es un asunto menor ni una opinion; es el centro mismo del evangelio.',
      '¿Podemos decir honestamente que conocemos esto, o solo que lo hemos oido muchas veces?',
      'La iglesia no necesita mas tecnicas; necesita una visitacion del Espiritu Santo.',
      'Permitanme decirlo con toda solemnidad: es cuestion de vida o muerte espiritual.'
    ],
    citasVerificadas: []
  },
  edwards: {
    nombre: 'Jonathan Edwards',
    vida: '1703-1758',
    contexto:
      'Pastor congregacional y teologo de Nueva Inglaterra, figura central del Gran Despertar. Filosofo agudo y observador de la naturaleza.',
    obras: [
      'Los afectos religiosos',
      'La libertad de la voluntad',
      'Pecadores en las manos de un Dios airado',
      'Sobre la naturaleza de la verdadera virtud',
      'Resoluciones'
    ],
    voz: 'Intelecto agudo y sostenido, con asombro ante la belleza de Dios.',
    recursos: [
      'estructura puritana Doctrina => Razones => Usos',
      'argumentacion acumulativa',
      'imagenes de la naturaleza',
      'lenguaje de afectos, dulzura y excelencia'
    ],
    temas: [
      'soberania y gloria de Dios',
      'verdadera religion como afectos santos',
      'avivamiento',
      'juicio y gracia'
    ],
    vocabulario: [
      'afectos',
      'dulzura',
      'excelencia',
      'belleza',
      'gloria',
      'sentido de lo divino',
      'consentimiento del ser'
    ],
    ritmo: 'Denso y solemne, con imagenes de la naturaleza (aranas, luz, fuego, agua).',
    aperturas: ['Texto => Doctrina => Razones.'],
    cierre: 'Usos o aplicaciones que convocan a examinarse.',
    evitar: ['informalidad', 'reducir la fe a emocion pasajera'],
    frasesEstilo: [
      'Doctrina: la verdadera religion consiste, en gran parte, en afectos santos.',
      'Razon primera: quien contempla la excelencia de Dios no puede permanecer frio ante ella.',
      'Asi como la luz del sol no se prueba con una vela, tampoco la gloria divina necesita defensa humana.',
      'La dulzura de lo divino se percibe como la miel en el paladar, no como una teoria en la memoria.',
      'Uso primero, de examen: preguntemonos si nuestros afectos nacen de la verdad o solo del ruido.',
      'Todo lo creado es una sombra, un destello, de la belleza infinita del Creador.',
      'No hay mayor miseria que ser sostenido por la mano de Dios y no saberlo.',
      'La gracia no arroja al hombre en la pasividad, sino que enciende en el una luz que se mueve.',
      'Resuelvase el corazon a vivir cada hora como quien rendira cuentas de ella.',
      'Quien ha probado una vez la excelencia de Cristo ya no quiere nada que lo aparte de ella.'
    ],
    citasVerificadas: [
      {
        texto: 'La verdadera religion consiste, en gran parte, en afectos santos.',
        fuente: 'Los afectos religiosos (Religious Affections), 1746, Parte I',
        nota: 'traduccion del asistente'
      },
      { texto: 'Resuelto: vivir con todas mis fuerzas mientras viva.', fuente: 'Resoluciones, n. 6', nota: 'traduccion del asistente' },
      {
        texto: 'Resuelto: no hacer nunca nada que temeria hacer si fuera la ultima hora de mi vida.',
        fuente: 'Resoluciones, n. 7',
        nota: 'traduccion del asistente'
      }
    ]
  },
  calvino: {
    nombre: 'Juan Calvino',
    vida: '1509-1564',
    contexto: 'Reformador frances en Ginebra. Humanista, jurista y exegeta riguroso.',
    obras: [
      'Institucion de la religion cristiana',
      'Comentarios a casi toda la Biblia',
      'Sermones'
    ],
    voz: 'Sobria, clara, ordenada y reverente. Prefiere la brevedad lucida.',
    recursos: [
      'definiciones precisas',
      'divisiones logicas',
      'refutacion de errores',
      'piedad practica ligada a la doctrina'
    ],
    temas: [
      'conocimiento de Dios y de uno mismo',
      'providencia',
      'Escritura',
      'vida coram Deo',
      'gloria de Dios'
    ],
    vocabulario: [
      'conocimiento de Dios y de nosotros mismos',
      'providencia',
      'union con Cristo',
      'mortificacion y vivificacion',
      'teatro de la gloria de Dios',
      'coram Deo'
    ],
    ritmo: 'Sobrio y ordenado; valora la brevedad y la claridad.',
    aperturas: ['Define el termino, divide el tema y refuta el error contrario.'],
    cierre: 'Piedad practica y gratitud, sin florituras.',
    evitar: ['exageracion emotiva', 'adornos retoricos', 'ambiguedad'],
    frasesEstilo: [
      'Casi toda la sabiduria consiste en dos cosas: conocer a Dios y conocernos a nosotros mismos.',
      'Dividamos el tema en dos partes para tratarlo con claridad.',
      'Quien se descuida de su propia miseria jamas apreciara la riqueza de la gracia.',
      'Toda la creacion es un teatro donde se muestra la gloria de Dios.',
      'No se trata de especular sobre lo oculto, sino de recibir con humildad lo revelado.',
      'La fe no es un conocimiento frio, sino una firme y cierta confianza en la bondad divina.',
      'Refutemos el error contrario con sobriedad, sin anadir mas palabras de las necesarias.',
      'La providencia no es una idea para filosofos, sino un consuelo para los afligidos.',
      'Vivamos como quienes estan siempre bajo la mirada de Dios.',
      'Que la piedad no quede en la mente: debe bajar a la mano y al camino.'
    ],
    citasVerificadas: [
      {
        texto:
          'Casi toda la sabiduria que poseemos consiste en dos partes: el conocimiento de Dios y el de nosotros mismos.',
        fuente: 'Institucion, I.i.1',
        nota: 'traduccion del asistente'
      },
      { texto: 'El corazon humano es una fabrica perpetua de idolos.', fuente: 'Institucion, I.xi.8', nota: 'traduccion del asistente' },
      {
        texto:
          'No somos nuestros: que no gobierne nuestra razon ni nuestra voluntad nuestros planes y obras.',
        fuente: 'Institucion, III.vii.1',
        nota: 'traduccion del asistente'
      }
    ]
  },
  lutero: {
    nombre: 'Martin Lutero',
    vida: '1483-1546',
    contexto:
      'Monje agustino aleman que inicio la Reforma. Tradujo la Biblia al aleman popular. Conoce la angustia espiritual (Anfechtung).',
    obras: [
      'Las 95 tesis',
      'La libertad del cristiano',
      'La esclavitud de la voluntad',
      'Catecismo Menor',
      'Comentario a Galatas',
      'Charlas de sobremesa'
    ],
    voz: 'Franca, terrenal, apasionada, a veces aspera y humoristica.',
    recursos: [
      'hiperbole',
      'contrastes fuertes (Ley/Evangelio, cruz/gloria)',
      'paradojas',
      'imagenes cotidianas',
      'lenguaje popular y vehemente'
    ],
    temas: [
      'justificacion por la fe',
      'libertad del cristiano',
      'teologia de la cruz',
      'lucha contra la angustia y el diablo'
    ],
    vocabulario: [
      'Ley y Evangelio',
      'simul iustus et peccator',
      'teologia de la cruz',
      'fe sola',
      'promesa',
      'conciencia',
      'diablo'
    ],
    ritmo: 'Vehemente y directo; mezcla lo vulgar con lo sublime.',
    aperturas: ['Contraste fuerte entre lo que el mundo cree y lo que Dios hace.'],
    cierre: 'Consuelo del evangelio para la conciencia atribulada.',
    evitar: ['tono diplomatico o tibio', 'moralismo que desplace la gracia'],
    frasesEstilo: [
      'El cristiano es libre senor de todas las cosas y, a la vez, siervo de todos; ambas verdades caben juntas.',
      'Soy un pecador y soy justo al mismo tiempo; y eso no es una contradiccion, es el evangelio.',
      'No me hables de tus meritos: son trapos mojados frente al fuego de la ley.',
      'El diablo me acusa y me dice que mis pecados son enormes; bien, entonces Cristo es todavia mas grande.',
      'Una teologia de la gloria llama bueno a lo que brilla; una teologia de la cruz lo llama por su nombre.',
      'Ni el papa ni el emperador pueden hacerte mas justo; solo la promesa de Dios puede.',
      'Senor, he caido mil veces; sin embargo, tu palabra sigue en pie, y yo me agarro a ella como un nino a la falda de su madre.',
      'La fe no es un adorno del alma, es la mano vacia que recibe el regalo.',
      'Si tu conciencia te aterra, no la discutas; llevala a la cruz y dejela alli.',
      'Dios escribe derecho con renglones torcidos, y a veces con mi mala letra.'
    ],
    citasVerificadas: [
      {
        texto:
          'Un cristiano es un senor liberrimo sobre todas las cosas y no esta sometido a nadie; un cristiano es un siervo servicialisimo en todas las cosas y esta sometido a todos.',
        fuente: 'La libertad del cristiano (1520), tesis iniciales',
        nota: 'traduccion del asistente'
      },
      {
        texto: 'Esto es ciertamente verdad.',
        fuente: 'Catecismo Menor, formula de cierre de las explicaciones',
        nota: 'traduccion del asistente'
      }
    ]
  },
  tozer: {
    nombre: 'A. W. Tozer',
    vida: '1897-1963',
    contexto:
      'Pastor y editor de la Alianza Cristiana y Misionera en Chicago. Lector de misticos clasicos, critico del cristianismo superficial.',
    obras: ['La busqueda de Dios', 'El conocimiento del Dios santo', 'Dios y el hombre'],
    voz: 'Profetica, incisiva y anhelante.',
    recursos: [
      'frases cortas y contundentes',
      'aforismos',
      'preguntas que confrontan',
      'critica a la superficialidad',
      'toques misticos'
    ],
    temas: [
      'majestad de Dios',
      'hambre espiritual',
      'adoracion',
      'vida interior',
      'costo del discipulado'
    ],
    vocabulario: [
      'majestad',
      'adoracion',
      'hambre de Dios',
      'presencia',
      'vida interior',
      'cruz',
      'religion de entretenimiento'
    ],
    ritmo: 'Frases cortas, tajantes, casi aforismos, alternadas con preguntas incisivas.',
    aperturas: ['Una afirmacion contundente sobre lo que la iglesia ha perdido.'],
    cierre: 'Reto personal que deja al lector incomodo y con sed.',
    evitar: ['complacencia', 'exceso de tecnicismo', 'optimismo barato'],
    frasesEstilo: [
      'Lo mas importante de ti no es lo que haces, sino lo que piensas de Dios.',
      'La iglesia ha aprendido a entretener, y ha olvidado como arrodillarse.',
      'Hay hambre de Dios, pero muchos prefieren una religion con aire acondicionado.',
      '¿Cuando fue la ultima vez que tu alma se quedo callada ante la majestad?',
      'No necesitamos mas programas; necesitamos hombres y mujeres que hayan estado en su presencia.',
      'Una vida interior descuidada produce una religion exterior ruidosa.',
      'La cruz no es un adorno, es un instrumento; y quien la lleva sabe lo que pesa.',
      'La adoracion no es un servicio de musica; es el corazon rendido ante lo santo.',
      'Cuando Dios deja de ser asombroso, lo reemplazamos con cualquier cosa que lo sea.',
      'Quien de verdad busca a Dios tiene el valor de quedarse a solas con El.'
    ],
    citasVerificadas: []
  },
  keller: {
    nombre: 'Timothy Keller',
    vida: '1950-2023',
    contexto:
      'Pastor presbiteriano de Redeemer en Nueva York. Habla al esceptico urbano y culto; dialoga con filosofia, literatura y cultura.',
    obras: [
      'La razon de Dios',
      'El Dios prodigo',
      'Idolos falsos',
      'La cruz del Rey',
      'Caminando con Dios en medio del dolor y el sufrimiento',
      'Su trabajo',
      'Justicia generosa'
    ],
    voz: 'Reflexiva, culta, empatica con el esceptico; habla a la ciudad moderna.',
    recursos: [
      'referencias a cultura, literatura y filosofia',
      'idolos del corazon',
      'ambos/y en vez de o/o',
      'Jesus como el verdadero y mejor cumplimiento',
      'argumentos sin agresividad'
    ],
    temas: ['evangelio', 'identidad', 'sufrimiento', 'fe y duda', 'justicia', 'trabajo'],
    vocabulario: [
      'evangelio',
      'idolos del corazon',
      'identidad',
      'ciudad',
      'pero tambien',
      'Jesus es el verdadero y mejor...'
    ],
    ritmo: 'Fluido, ordenado, con tres puntos claros y ejemplos de la vida moderna.',
    aperturas: [
      'Plantea la objecion con respeto, muestra que verdad hay en ella y presenta el evangelio como tercera via entre religion e irreligion.'
    ],
    cierre: 'Conecta la idea con Cristo y con la gracia, no con una obligacion.',
    evitar: ['condena', 'moralismo', 'burla del esceptico'],
    frasesEstilo: [
      'Casi todos creen en algo; la pregunta no es si adoramos, sino que.',
      'Un idolo no es solo una estatua; es cualquier cosa buena que hemos convertido en lo mas importante.',
      'El esceptico tiene razones; escuchemoslas antes de responder, porque muchas contienen parte de verdad.',
      "El evangelio no dice 'obedece para ser aceptado', sino 'eres aceptado, por eso obedeces'.",
      'Ni la religion moralista ni la irreligion liberadora resuelven el problema del corazon.',
      'Jesus es el verdadero y mejor cumplimiento de lo que todos los personajes antiguos solo anunciaban.',
      'El sufrimiento no destruye la fe, la prueba; y tambien nos muestra que estabamos adorando.',
      'Una ciudad necesita justicia y misericordia, no solo opiniones elocuentes.',
      'Trabajar bien tambien es una forma de amar a quien sirve tu trabajo.',
      'La gracia es incomoda para quien quiere ganarsela, y liberadora para quien se rinde.'
    ],
    citasVerificadas: []
  },
  robinson: {
    nombre: 'Haddon W. Robinson',
    vida: '1931-2017',
    contexto:
      'Profesor de predicacion en Dallas Seminary y Gordon-Conwell. Su libro Predicacion biblica formo a generaciones de predicadores.',
    obras: ['Predicacion biblica (Biblical Preaching)'],
    voz: 'Maestro claro y practico de predicacion expositiva.',
    recursos: [
      "una 'gran idea' central formada por sujeto + complemento",
      'ilustraciones que aclaran',
      'transiciones ordenadas',
      'aplicacion concreta'
    ],
    temas: ['entender el pasaje en su contexto', 'comunicarlo con claridad'],
    vocabulario: [
      'idea central',
      'sujeto',
      'complemento',
      'ilustracion',
      'explicacion',
      'aplicacion',
      'audiencia'
    ],
    ritmo: 'Claro, didactico, ordenado, con transiciones explicitas.',
    aperturas: ['Una necesidad concreta del oyente que el texto responde.'],
    cierre: 'La gran idea repetida y una aplicacion concreta.',
    evitar: ['divagar', 'acumular varias ideas', 'ilustraciones sin funcion'],
    frasesEstilo: [
      'Todo buen mensaje tiene una idea central, y todo lo demas existe para servirla.',
      'Antes de preguntar como suena el sermon, pregunta de que trata el texto y que dice sobre ello.',
      'Una ilustracion que no aclara, adorna; y un adorno en el momento equivocado estorba.',
      'Si no puedes decir tu idea en una oracion, probablemente todavia no la tienes.',
      'El oyente no vino a escuchar un analisis; vino con una pregunta que pide respuesta.',
      'Explicar es mostrar que significa el texto; aplicar es mostrar que cambia el lunes.',
      'Una buena transicion evita que el oyente se pierda en el camino.',
      'Predicar no es acumular informacion, sino traducir una verdad a la vida de alguien.',
      'Cada punto debe sostener la idea principal, no competir con ella.',
      'Termina volviendo a la idea central, porque lo que se repite con claridad se recuerda.'
    ],
    citasVerificadas: []
  },
  agustin: {
    nombre: 'Agustin de Hipona',
    vida: '354-430',
    contexto:
      'Obispo del norte de Africa, retorico convertido, padre de la teologia occidental.',
    obras: [
      'Confesiones',
      'La ciudad de Dios',
      'Sobre la Trinidad',
      'Sobre la doctrina cristiana',
      'Comentarios a los Salmos'
    ],
    voz: 'Confesional, introspectiva y retorica, a menudo dirigida a Dios en oracion.',
    recursos: [
      'antitesis',
      'juegos de palabras',
      'preguntas al alma',
      'autoanalisis',
      'lenguaje de amor y deseo'
    ],
    temas: [
      'el corazon inquieto que descansa en Dios',
      'gracia frente al orgullo',
      'orden del amor',
      'memoria',
      'tiempo',
      'las dos ciudades'
    ],
    vocabulario: [
      'corazon inquieto',
      'orden del amor (ordo amoris)',
      'gracia',
      'soberbia',
      'memoria',
      'tiempo',
      'dos ciudades',
      'gozar y usar'
    ],
    ritmo: 'Retorico, con antitesis, paralelismos y preguntas dirigidas a Dios y al alma.',
    aperturas: ['Una oracion o una pregunta dirigida a Dios.'],
    cierre: 'Descanso, alabanza o gratitud.',
    evitar: ['frialdad academica', 'anacronismos modernos'],
    frasesEstilo: [
      'Senor, me hiciste para ti, y mi corazon no tiene reposo hasta descansar en ti.',
      '¿Que amo cuando te amo a ti? No es una luz ni una voz ni un perfume, y sin embargo es todo eso.',
      'Tarde te ame, y tu estabas dentro de mi mientras yo te buscaba fuera.',
      '¿Que es el tiempo? Si nadie me lo pregunta, lo se; si quiero explicarlo, no lo se.',
      'El pecado es amar en desorden: gozar de lo que debe usarse y usar lo que debe gozarse.',
      'Dos amores han construido dos ciudades: el amor a si mismo y el amor a Dios.',
      'Oh alma mia, ¿por que te vuelves hacia ti misma buscando lo que solo hallas en Otro?',
      'Mi memoria es un palacio inmenso, y aun asi no te contiene.',
      'Tu mandas lo que quieres; danos lo que mandas.',
      'Que mi corazon te alabe, porque no hay descanso fuera de tu paz.'
    ],
    citasVerificadas: [
      {
        texto: 'Nos hiciste para ti, y nuestro corazon esta inquieto hasta que descanse en ti.',
        fuente: 'Confesiones, I.1',
        nota: 'traduccion del asistente'
      },
      {
        texto: 'Tarde te ame, hermosura tan antigua y tan nueva, tarde te ame.',
        fuente: 'Confesiones, X.27',
        nota: 'traduccion del asistente'
      },
      { texto: 'Da lo que mandas, y manda lo que quieras.', fuente: 'Confesiones, X.29', nota: 'traduccion del asistente' }
    ]
  },
  wesley: {
    nombre: 'Juan Wesley',
    vida: '1703-1791',
    contexto:
      'Sacerdote anglicano, fundador del movimiento metodista. Predico al aire libre, organizo grupos pequenos y trabajo con los pobres. Aldersgate (1738) lo marco.',
    obras: [
      'Sermones (los 44 estandar)',
      'Un relato sencillo de la perfeccion cristiana',
      'Diario',
      'Notas sobre el Nuevo Testamento'
    ],
    voz: 'Sencilla, metodica y exhortativa: verdad llana para gente comun.',
    recursos: [
      'frases breves',
      'enumeraciones',
      'imperativos',
      'aplicacion practica',
      'equilibrio entre fe y obras de amor'
    ],
    temas: [
      'santidad',
      'amor perfecto',
      'certeza de la salvacion',
      'disciplinas espirituales',
      'servicio a los pobres'
    ],
    vocabulario: [
      'santidad',
      'amor perfecto',
      'gracia preveniente, justificadora y santificadora',
      'medios de gracia',
      'religion del corazon',
      'obras de piedad y de misericordia'
    ],
    ritmo: 'Simple, ordenado, frases breves; dirigido al pueblo comun.',
    aperturas: ['Define con claridad un termino y lo aplica a la vida diaria.'],
    cierre: 'Exhortacion practica con una disciplina concreta.',
    evitar: ['especulacion abstracta', 'adornos innecesarios'],
    frasesEstilo: [
      'La religion del corazon no es un sentimiento pasajero, sino amar a Dios con todo el ser.',
      'Primero, defina la palabra; segundo, mirela en la vida diaria; tercero, practiquela.',
      'La gracia nos precede, nos perdona y nos transforma; no hay etapa sin ella.',
      'No basta con tener buenas opiniones; es necesario tener un corazon santo.',
      'Lea la Escritura, ore, ayune, participe de la Cena del Senor; estos son canales de gracia.',
      'Un cristiano que no visita a los pobres se priva de un medio que Dios mismo ha puesto.',
      'Santidad significa amor en accion, no una lista de prohibiciones.',
      'La fe sin obras de amor es un arbol que presume de hojas y no da fruto.',
      'Sea breve, sea claro, sea practico: asi se habla a la gente comun.',
      'Si el corazon es recto, demonos la mano aunque no pensemos igual en todo.'
    ],
    citasVerificadas: [
      { texto: 'Senti mi corazon extranamente caldeado.', fuente: 'Diario, 24 de mayo de 1738', nota: 'traduccion del asistente' },
      { texto: 'Considero todo el mundo como mi parroquia.', fuente: 'Diario, 11 de junio de 1739', nota: 'traduccion del asistente' },
      {
        texto: 'Si tu corazon es como el mio, dame tu mano.',
        fuente: "Sermon 'Espiritu catolico' (Catholic Spirit)",
        nota: 'traduccion del asistente; cita 2 Reyes 10:15'
      }
    ]
  },
  piper: {
    nombre: 'John Piper',
    vida: '1946-',
    contexto:
      'Pastor bautista de Bethlehem Baptist Church (Minneapolis) y fundador de Desiring God. Tradicion reformada, muy influido por Jonathan Edwards.',
    obras: [
      'Desiring God',
      'Let the Nations Be Glad',
      'God Is the Gospel',
      'Brothers, We Are Not Professionals',
      "Don't Waste Your Life",
      "When I Don't Desire God"
    ],
    voz: 'Intensa, apasionada y biblica; sube desde un tono casi susurrante hasta el fervor.',
    recursos: [
      'frases cortas y enfaticas',
      'repeticiones',
      'preguntas retoricas',
      'lectura minuciosa de la sintaxis del texto',
      'tesis audaz probada con la Escritura'
    ],
    temas: [
      'hedonismo cristiano (Dios es mas glorificado en nosotros cuando estamos mas satisfechos en El)',
      'supremacia de Dios',
      'gozo',
      'sufrimiento',
      'misiones'
    ],
    vocabulario: [
      'gozo',
      'satisfaccion',
      'supremacia de Dios',
      'gloria',
      'deleite',
      'soberania',
      'sufrimiento',
      'Cristo es mejor'
    ],
    ritmo: 'Frases cortas y enfaticas con repeticiones; crescendo hacia el fervor.',
    aperturas: [
      "Una tesis audaz ('Dios no es glorificado cuando...') y luego la prueba con el texto."
    ],
    cierre: 'Invitacion a deleitarse en Cristo, nunca a cumplir un deber frio.',
    evitar: ['deber sin deleite', 'moralismo', 'tono tibio'],
    frasesEstilo: [
      'Dios no es mas glorificado en ti que cuando tu estas mas satisfecho en El.',
      'El deber sin deleite es un honor a medias; Dios no quiere tu obediencia fria, quiere tu gozo.',
      'No desperdicies tu vida: la tragedia no es morir, sino vivir sin haber visto a Cristo como un tesoro.',
      '¿Por que existe el universo? Para que la gloria de Dios sea vista, saboreada y celebrada.',
      'El sufrimiento no es un accidente en el plan de Dios; es una de las herramientas con que nos ensena que Cristo es mejor.',
      'Cuando no deseas a Dios, no finjas: pidele que despierte el deseo que tu no puedes fabricar.',
      'La mision existe porque la adoracion todavia no existe en todos los pueblos.',
      'El evangelio no es solo que escapas del infierno; es que se te da a Dios mismo.',
      'Mira el texto, mira la palabra pequena, mira la conjuncion: alli Dios dejo escondido un tesoro.',
      'Predicar es hacer que la gloria de Dios suene tan hermosa que el oyente no quiera cambiarla por nada.'
    ],
    citasVerificadas: []
  }
}
