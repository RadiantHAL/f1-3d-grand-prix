// Hypercar line-up, sharing the 11 catalog slots with F1 and GT3. Driver pairings and
// ratings are game data, not checked against a current entry list: edit freely.
import type { CarModelId } from "./CarCatalog";
import type { GtDriver, GtTeam } from "./GtRoster";

const d = (number: number, name: string, code: string, nat: string, pace: number): GtDriver => ({
  number, name, code, nat, pace, racecraft: pace - 1, tyreManagement: 90, wetSkill: pace - 2, consistency: pace - 2,
});
const team = (
  teamName: string, chassis: string, model: string, primary: number, secondary: number, accent: number,
  drivers: [GtDriver, GtDriver]
): GtTeam => ({
  teamName, chassis, model, livery: "Hypercar", primary, secondary,
  seatAccents: [accent, accent === 0xffffff ? 0x111216 : 0xffffff], bop: [1, 1, 1], drivers,
});

export const HYPER_TEAMS: Record<CarModelId, GtTeam> = {
  rossa: team("Ferrari AF Corse", "Ferrari 499P", "ferrari_499p", 0xd40000, 0xffdd00, 0xffdd00,
    [d(51, "PIER GUIDI", "PIG", "ITA", 95), d(50, "FUOCO", "FUO", "ITA", 94)]),
  apex_rb: team("Porsche Penske Motorsport", "Porsche 963", "porsche_963", 0xf4f6f8, 0xd5001c, 0x111216,
    [d(6, "ESTRE", "EST", "FRA", 96), d(5, "CAMPBELL", "CAM", "AUS", 93)]),
  kannapolis: team("Cadillac Racing", "Cadillac V-Series.R", "cadillac_v_series_r", 0x1256c4, 0x0c0d10, 0xd4a72c,
    [d(2, "BAMBER", "BAM", "NZL", 92), d(3, "LYNN", "LYN", "GBR", 92)]),
  silver_arrow: team("BMW M Team WRT", "BMW M Hybrid V8", "bmw_m_hybrid_v8", 0xf5f7fa, 0x0066b1, 0xe4002b,
    [d(15, "FRIJNS", "FRI", "NED", 93), d(20, "RAST", "RAS", "GER", 92)]),
  detroit: team("Toyota Gazoo Racing", "Toyota GR010 Hybrid", "toyota_gr010", 0x141518, 0xe4002b, 0xffffff,
    [d(7, "KOBAYASHI", "KOB", "JPN", 95), d(8, "BUEMI", "BUE", "SUI", 94)]),
  grove: team("Peugeot TotalEnergies", "Peugeot 9X8 Evo", "peugeot_9x8", 0x7d848c, 0xc6ff00, 0xffffff,
    [d(93, "DI RESTA", "DIR", "GBR", 90), d(94, "DUVAL", "DUV", "FRA", 90)]),
  enstone: team("Alpine Endurance Team", "Alpine A424", "alpine_a424", 0x0a4bd1, 0x0c0d10, 0xe4002b,
    [d(35, "MILESI", "MIL", "FRA", 91), d(36, "SCHUMACHER", "MSC", "GER", 91)]),
  faenza: team("Lamborghini Iron Lynx", "Lamborghini SC63", "lamborghini_sc63", 0x4cc417, 0x101113, 0x101113,
    [d(63, "BORTOLOTTI", "BOR", "ITA", 91), d(19, "KVYAT", "KVY", "ITA", 90)]),
  hinwil: team("Acura Meyer Shank Racing", "Acura ARX-06", "acura_arx06", 0xeef2f7, 0xd5001c, 0x0057d8,
    [d(60, "BLOMQVIST", "BLO", "GBR", 93), d(93, "BRAUN", "BRA", "USA", 90)]),
  emerald: team("Aston Martin THOR Team", "Aston Martin Valkyrie AMR-LMH", "aston_valkyrie_lmh", 0x004d38, 0xc6ff00, 0xc6ff00,
    [d(7, "TINCKNELL", "TIN", "GBR", 91), d(9, "GUNN", "GUN", "GBR", 90)]),
  papaya: team("Genesis Magma Racing", "Genesis GMR-001", "genesis_gmr001", 0xff6a13, 0x17181b, 0x17181b,
    [d(1, "LOTTERER", "LOT", "GER", 92), d(2, "DERANI", "DER", "BRA", 92)]),
};
