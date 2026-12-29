// Nomes comerciais de medicamentos -> princípio ativo, como aparece no e-Fisco e no CATMAT.
// Servem só para a busca. Os testes conferem se cada nome leva a um item da lista.
// Para incluir: marca (minúscula, sem acento) e princípio ativo. Variações separadas por "|".
// Quando os dois catálogos usam nomes diferentes: ['nome no e-Fisco', 'nome no CATMAT'].
export const MARCAS = Object.entries({
  // dor, febre e inflamação
  'novalgina|anador|magnopyrol': 'dipirona', tylenol: 'paracetamol', tylex: 'paracetamol codeina', 'aas|aspirina': 'acido acetilsalicilico', 'buscopan composto': 'escopolamina dipirona', buscopan: 'escopolamina',
  'advil|alivium': 'ibuprofeno', voltaren: 'diclofenaco sodico', cataflan: 'diclofenaco potassico', profenid: 'cetoprofeno', tilatil: 'tenoxicam', feldene: 'piroxicam', nisulid: 'nimesulida', bextra: 'parecoxibe',
  tramal: 'tramadol', dimorf: 'morfina', dolantina: 'petidina', nubain: 'nalbufina',
  // anestesia, sedação e emergência
  'xilocaina|xylocaina': 'lidocaina', 'marcaina|neocaina': 'bupivacaina', naropin: 'ropivacaina', diprivan: 'propofol', dormonid: 'midazolam', ketamin: ['dextrocetamina', 'escetamina'], precedex: 'dexmedetomidina', ultiva: 'remifentanila',
  quelicin: 'suxametonio', esmeron: 'rocuronio', nimbium: 'cisatracurio', tracrium: 'atracurio', bridion: 'sugamadex', narcan: 'naloxona', lanexat: 'flumazenil', prostigmine: 'neostigmina', levophed: 'norepinefrina', efortil: 'etilefrina',
  // sistema nervoso
  rivotril: 'clonazepam', valium: 'diazepam', lorax: 'lorazepam', frisium: 'clobazam', haldol: 'haloperidol', gardenal: 'fenobarbital', hidantal: 'fenitoina', tegretol: 'carbamazepina', trileptal: 'oxcarbazepina', depakene: 'acido valproico', depakote: 'divalproato de sodio',
  keppra: 'levetiracetam', topamax: 'topiramato', lyrica: 'pregabalina', amplictil: 'clorpromazina', neozine: 'levomepromazina', akineton: 'biperideno', prozac: 'fluoxetina', zoloft: 'sertralina', tryptanol: 'amitriptilina', tofranil: 'imipramina',
  'ritalina|concerta': 'metilfenidato', risperdal: 'risperidona', zyprexa: 'olanzapina', seroquel: 'quetiapina', carbolitium: 'carbonato de litio', prolopa: 'levodopa benserazida', lioresal: 'baclofeno', mestinon: 'piridostigmina',
  // antibióticos, antifúngicos, antivirais e antiparasitários
  amoxil: 'amoxicilina', clavulin: 'amoxicilina clavulanato', unasyn: 'ampicilina sulbactam', keflex: 'cefalexina', keflin: 'cefalotina', kefazol: 'cefazolina', rocefin: 'ceftriaxona', fortaz: 'ceftazidima', maxcef: 'cefepima', tazocin: 'piperacilina tazobactam',
  meronem: 'meropenem', tienam: 'imipenem', benzetacil: 'benzilpenicilina benzatina', zitromax: 'azitromicina', klaricid: 'claritromicina', cipro: 'ciprofloxacino', 'levaquin|tavanic': 'levofloxacino', avalox: 'moxifloxacino', bactrim: 'sulfametoxazol trimetoprima',
  flagyl: 'metronidazol', zyvox: 'linezolida', targocid: 'teicoplanina', vancocina: 'vancomicina', tygacil: 'tigeciclina', cubicin: 'daptomicina', macrodantina: 'nitrofurantoina', garamicina: 'gentamicina',
  zoltec: 'fluconazol', sporanox: 'itraconazol', vfend: 'voriconazol', nizoral: 'cetoconazol', zovirax: 'aciclovir', cymevene: 'ganciclovir', zentel: 'albendazol', pantelmin: 'mebendazol', revectina: 'ivermectina',
  // corticoides e alergia
  decadron: 'dexametasona', 'solu ?medrol': 'metilprednisolona', 'solu ?cortef': 'hidrocortisona', meticorten: 'prednisona', 'prelone|predsim': 'prednisolona', celestone: 'betametasona', fenergan: 'prometazina', polaramine: 'dexclorfeniramina', claritin: 'loratadina',
  // respiratório
  aerolin: 'salbutamol', berotec: 'fenoterol', atrovent: 'ipratropio', duovent: 'ipratropio fenoterol', clenil: 'beclometasona', 'symbicort|alenia': 'formoterol budesonida', pulmicort: 'budesonida', spiriva: 'tiotropio', bricanyl: 'terbutalina', fluimucil: 'acetilcisteina', mucosolvan: 'ambroxol',
  // digestivo
  plasil: 'metoclopramida', dramin: 'dimenidrinato', 'zofran|vonau': 'ondansetrona', digesan: 'bromoprida', motilium: 'domperidona', luftal: 'simeticona', losec: 'omeprazol', pantozol: 'pantoprazol', tagamet: 'cimetidina', dulcolax: 'bisacodil', imosec: 'loperamida', floratil: 'saccharomyces boulardii', enterogermina: 'bacillus clausii', ursacol: 'acido ursodesoxicolico',
  // coração, pressão e circulação
  lasix: 'furosemida', aldactone: 'espironolactona', higroton: 'clortalidona', capoten: 'captopril', renitec: 'enalapril', cozaar: 'losartana', aldomet: 'metildopa', inderal: 'propranolol', selozok: 'metoprolol succinato', seloken: 'metoprolol', cardizem: 'diltiazem', adalat: 'nifedipino', norvasc: 'anlodipino',
  apresolina: 'hidralazina', atensina: 'clonidina', isordil: 'isossorbida dinitrato', monocordil: 'isossorbida mononitrato', sustrate: 'propatilnitrato', tridil: 'nitroglicerina', nipride: 'nitroprussiato', cedilanide: 'deslanosideo', 'ancoron|atlansil': 'amiodarona', entresto: 'sacubitril valsartana',
  clexane: 'enoxaparina', liquemine: 'heparina', marevan: 'varfarina', xarelto: 'rivaroxabana', eliquis: 'apixabana', plavix: 'clopidogrel', actilyse: 'alteplase', transamin: 'acido tranexamico', kanakion: 'fitomenadiona', noripurum: ['hidroxido ferrico sacarato', 'ferro iii'],
  // hormônios, diabetes e obstetrícia
  glifage: 'metformina', daonil: 'glibenclamida', lantus: 'insulina glargina', novorapid: 'insulina asparte', 'puran( t4)?|synthroid|euthyrox': 'levotiroxina', methergin: 'metilergometrina', syntocinon: 'ocitocina',
  // pele, curativos e outros
  kollagenase: 'colagenase', dermazine: 'sulfadiazina de prata', bactroban: 'mupirocina', nebacetin: 'neomicina bacitracina', bepantol: 'dexpantenol', dersani: 'acidos graxos essenciais', povidine: 'iodopovidona', riohex: 'clorexidina', diamox: 'acetazolamida', mabthera: 'rituximabe', humira: 'adalimumabe',
}).map(([marcas, ativo]) => [new RegExp(`\\b(${marcas})\\b`), ...[ativo, ativo].flat().slice(0, 2)]);   // [expressão, nome no e-Fisco, nome no CATMAT]
