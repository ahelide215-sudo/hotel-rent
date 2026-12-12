// Offline fallback + built-in defaults. The live site reads GET /api/hotels and GET /api/settings, which are edited in /admin.
// `booked` = day offsets from today when the hotel is fully booked.
const SITE_CONFIG = {
  // Default concierge WhatsApp number (international format without '+' or spaces) — editable from your backend/admin panel
  defaultWhatsapp: "919876543210",
  defaultWhatsappMessage: "Hi Staybook! I'd like help finding a hotel room.",
  socialLinks: {
    facebook: "https://facebook.com",
    instagram: "https://instagram.com",
    youtube: "https://youtube.com"
  },
  // Page text. Edited in /admin → Page content; anything left blank there falls back to these defaults.
  content: {
    brandName: "staybook",
    currency: "$",
    serviceFeePercent: 10,
    seo: {
      title: "Staybook – Find & book hotel rooms across India",
      description: "Compare boutique inns, heritage mansions and mountain lodges with live availability. Book in minutes or chat with our concierge on WhatsApp."
    },
    hero: {
      title: "Curated stays for your next escape",
      subtitle: "Compare boutique inns, heritage mansions, and scenic lodges with instant availability."
    },
    trust: ["Live availability", "No hidden fees", "Pay at the property", "WhatsApp concierge"],
    popup: {
      enabled: true,
      delaySeconds: 5,
      badge: "Concierge Desk",
      title: "Need help planning your stay?",
      intro: "Send us your travel preferences and our team will get back to you with tailored recommendations and group rates.",
      success: "Enquiry sent! Our team will contact you shortly."
    },
    footer: {
      tagline: "Hand-picked stays, honest prices.",
      note: "Staybook · Questions? Tap the WhatsApp button."
    }
  }
};

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const HOTELS = [
  { id: 1, name: "Harbour Light Inn", city: "Goa", type: "Boutique", rating: 4.8, reviews: 212, price: 120,
    whatsapp: "919876543211",
    amenities: ["Wi-Fi", "Breakfast", "Pool", "Sea view"], booked: [],
    about: "A quiet 24-room inn a short walk from the beach, with a rooftop pool.",
    rooms: [{ name: "Standard double", beds: "1 queen bed", size: 22, guests: 2, price: 120, left: 3 },
            { name: "Sea-view suite", beds: "1 king bed + sofa bed", size: 38, guests: 4, price: 210, left: 1 }] },
  { id: 2, name: "Old Quarter Stay", city: "Kolkata", type: "Heritage", rating: 4.6, reviews: 148, price: 75,
    whatsapp: "919876543212",
    amenities: ["Wi-Fi", "Breakfast", "Courtyard"], booked: [],
    about: "A restored 1920s mansion with high ceilings and a shaded courtyard.",
    rooms: [{ name: "Courtyard room", beds: "1 double bed", size: 20, guests: 2, price: 75, left: 4 },
            { name: "Family room", beds: "2 double beds", size: 32, guests: 4, price: 130, left: 2 }] },
  { id: 3, name: "Skyline Business Hotel", city: "Mumbai", type: "Business", rating: 4.4, reviews: 530, price: 150,
    whatsapp: "919876543213",
    amenities: ["Wi-Fi", "Gym", "Desk", "Airport shuttle"], booked: [],
    about: "Walkable to the business district, with 24-hour check-in.",
    rooms: [{ name: "Executive single", beds: "1 single bed", size: 18, guests: 1, price: 150, left: 6 },
            { name: "Executive double", beds: "1 king bed", size: 26, guests: 2, price: 185, left: 5 }] },
  { id: 4, name: "Pine Ridge Lodge", city: "Darjeeling", type: "Lodge", rating: 4.9, reviews: 96, price: 95,
    whatsapp: "919876543214",
    amenities: ["Wi-Fi", "Fireplace", "Mountain view", "Breakfast"], booked: [],
    about: "Timber cabins above the tea gardens, with views of Kanchenjunga.",
    rooms: [{ name: "Cabin for two", beds: "1 queen bed", size: 24, guests: 2, price: 95, left: 2 },
            { name: "Cabin for six", beds: "3 double beds", size: 48, guests: 6, price: 220, left: 1 }] },
  { id: 5, name: "Lakeside Courtyard", city: "Udaipur", type: "Boutique", rating: 4.7, reviews: 301, price: 180,
    whatsapp: "919876543215",
    amenities: ["Wi-Fi", "Pool", "Lake view", "Spa"], booked: [],
    about: "Twelve rooms around a quiet courtyard facing the lake.",
    rooms: [{ name: "Garden room", beds: "1 king bed", size: 28, guests: 2, price: 180, left: 3 },
            { name: "Lake suite", beds: "1 king bed + lounge", size: 45, guests: 3, price: 320, left: 1 }] },
  { id: 6, name: "Transit Capsule Hub", city: "Delhi", type: "Budget", rating: 4.1, reviews: 780, price: 45,
    whatsapp: "919876543216",
    amenities: ["Wi-Fi", "Lockers", "Metro nearby"], booked: [],
    about: "Private capsules and compact rooms five minutes from the metro.",
    rooms: [{ name: "Capsule", beds: "1 single bed", size: 4, guests: 1, price: 45, left: 9 },
            { name: "Compact twin", beds: "2 single beds", size: 14, guests: 2, price: 70, left: 5 }] },
];
