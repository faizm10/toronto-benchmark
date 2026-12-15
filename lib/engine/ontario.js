// Ontario Line · conceptual geometry and simulator assumptions.
//
// Source for the line's extent: raw/ontario-line/Metrolinx-Ontario-Line-project.html
// ("15.6-km subway line … 15 new stations … from Exhibition Place, through downtown,
// to Line 5 Eglinton at Don Mills Road"). That page does not list coordinates or a
// verified alignment. Station names follow Metrolinx's published station list. Positions
// are HAND-PLACED APPROXIMATIONS near the named intersections, connected with straight
// segments. Interchange stations reuse the GTFS coordinates of the TTC station they
// connect to. This is not GTFS, not an engineering alignment and not in service.
export const ontarioLine = {
  id: "ontario",
  name: "Ontario Line",
  status: "Under construction · approximate geometry",
  colour: "#00a3e0",
  km: 15.6,
  stations: [
    { name: "Exhibition", xy: [-79.4183, 43.6362] },
    { name: "King–Bathurst", xy: [-79.4033, 43.6439] },
    { name: "Queen–Spadina", xy: [-79.3963, 43.6487] },
    { name: "Osgoode", xy: [-79.386688, 43.651099], ttc: "OSGOODE", line: 1 },
    { name: "Queen", xy: [-79.379388, 43.652749], ttc: "QUEEN", line: 1 },
    { name: "Moss Park", xy: [-79.3698, 43.6548] },
    { name: "Corktown", xy: [-79.3598, 43.6537] },
    { name: "East Harbour", xy: [-79.3442, 43.6558] },
    { name: "Riverside–Leslieville", xy: [-79.3366, 43.6614] },
    { name: "Gerrard", xy: [-79.3373, 43.6687] },
    { name: "Pape", xy: [-79.344937, 43.679799], ttc: "PAPE", line: 2 },
    { name: "Cosburn", xy: [-79.3437, 43.6889] },
    { name: "Thorncliffe Park", xy: [-79.3448, 43.7046] },
    { name: "Flemingdon Park", xy: [-79.3331, 43.7137] },
    { name: "Science Centre", xy: [-79.3385, 43.7211] },
  ],
};

// Simulator assumption (engine toronto-capital-3 onward). The opening year is not
// known. Each run draws it from 2031–2035 using a random stream that is separate from
// the annual stream, so every operator in a matched comparison sees the same year.
// After opening, Line 1 crowding relief ramps up linearly over three years to the
// Metrolinx PDBC 80 m refined concept's 15% busiest-hour reduction at Bloor–Yonge
// (table 4-5, 2041 forecast). The 100 m concept (22%) is not used.
export const ontarioAssumptions = {
  earliest: 2031,
  latest: 2035,
  relief: 0.15,
  rampYears: 3,
  line: 1,
};
