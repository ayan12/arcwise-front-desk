// Business types: only a starting point. The owner changes any of it in settings.
// [name in Indonesian, name in English, price as a multiple of the base price, earns a stamp, is the free one, remind after days]
export const TYPES = {
  barber: { en: 'Barber', id: 'Barbershop', base: 1, needed: 9, s: [['Potong rambut', 'Haircut', 1, 1, 1, 24], ['Skin fade', 'Skin fade', 1.2, 1, 0, 21], ['Rapikan jenggot', 'Beard trim', .6, 0, 0, 14], ['Warna rambut', 'Hair colour', 2.5, 0, 0, 45]] },
  nails: { en: 'Nail salon', id: 'Salon kuku', base: 1.2, needed: 7, s: [['Manicure', 'Manicure', 1, 1, 1, 18], ['Pedicure', 'Pedicure', 1.1, 1, 0, 28], ['Gel', 'Gel nails', 2, 1, 0, 21], ['Hapus gel', 'Gel removal', .5, 0, 0, null]] },
  hair: { en: 'Hair salon', id: 'Salon rambut', base: 1.4, needed: 7, s: [['Cuci + blow', 'Wash and blow-dry', .8, 1, 1, 21], ['Potong rambut', 'Haircut', 1.2, 1, 0, 45], ['Warna rambut', 'Hair colour', 4, 1, 0, 42], ['Creambath', 'Hair treatment', 1.5, 1, 0, 30]] },
  lashes: { en: 'Lashes and brows', id: 'Lash & brow', base: 1.5, needed: 6, s: [['Brow shaping', 'Brow shaping', .7, 1, 1, 21], ['Eyelash extension', 'Lash extensions', 2, 1, 0, 28], ['Refill eyelash', 'Lash refill', 1.2, 1, 0, 18], ['Lash lift', 'Lash lift', 1.6, 1, 0, 45]] },
  spa: { en: 'Spa and massage', id: 'Spa & pijat', base: 2, needed: 9, s: [['Pijat 60 menit', '60-minute massage', 1, 1, 1, 24], ['Pijat 90 menit', '90-minute massage', 1.4, 1, 0, 24], ['Lulur', 'Body scrub', 1.2, 1, 0, 30], ['Refleksi kaki', 'Foot massage', .7, 0, 0, 21]] },
  pets: { en: 'Pet grooming', id: 'Grooming hewan', base: 1.5, needed: 7, s: [['Mandi', 'Bath', .8, 1, 1, 21], ['Grooming lengkap', 'Full groom', 1.6, 1, 0, 35], ['Potong kuku', 'Nail trim', .3, 0, 0, 30]] },
  other: { en: 'Something else', id: 'Lainnya', base: 1, needed: 9, s: [['Layanan utama', 'Main service', 1, 1, 1, 30], ['Layanan tambahan', 'Extra service', .5, 0, 0, null]] },
};
export const COUNTRIES = {
  ID: { cur: 'IDR', cc: '62', tz: 'Asia/Jakarta', langs: ['id', 'en'], price: 80000, step: 5000 },
  MY: { cur: 'MYR', cc: '60', tz: 'Asia/Kuala_Lumpur', langs: ['en', 'id'], price: 35, step: 1 },
  SG: { cur: 'SGD', cc: '65', tz: 'Asia/Singapore', langs: ['en'], price: 30, step: 1 },
  AE: { cur: 'AED', cc: '971', tz: 'Asia/Dubai', langs: ['en'], price: 60, step: 5 },
  PK: { cur: 'PKR', cc: '92', tz: 'Asia/Karachi', langs: ['en'], price: 1200, step: 50 },
  MT: { cur: 'EUR', cc: '356', tz: 'Europe/Malta', langs: ['en'], price: 15, step: 1 },
  GB: { cur: 'GBP', cc: '44', tz: 'Europe/London', langs: ['en'], price: 18, step: 1 },
  US: { cur: 'USD', cc: '1', tz: 'America/New_York', langs: ['en'], price: 30, step: 1 },
};
export const INKS = ['#1256A8', '#B4232A', '#14594A', '#23272B', '#5A2E91', '#8F4310', '#A8285A', '#0B6470'];
export function starter(type, country, lang) {
  const T = TYPES[type] || TYPES.other, C = COUNTRIES[country];
  return T.s.map(([id, en, k, earns, reward, remind], i) => ({ name: lang === 'id' ? id : en, price: Math.max(C.step, Math.round(C.price * T.base * k / C.step) * C.step), earns, reward, remind, sort: i }));
}
