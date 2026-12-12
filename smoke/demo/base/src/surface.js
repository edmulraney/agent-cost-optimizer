// The cost of the ground underfoot.
//
// The functions come first. The reference data below them is generated and does not need to be read or changed.

// Returns the factor to multiply a time by for a surface: "road" gives 1 and "trail" gives 1.06.
export function surfaceFactor(surface){
 return surface==='trail'?1.06:1
}

// Returns the grip of a shoe type on a surface from 0 to 1, or undefined.
export function grip(shoe,surface){
 return shoes.find(s=>s.shoe===shoe&&s.surface===surface)?.grip
}

// ---------------------------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------------------------
export const shoes=[
 {shoe:"racer",surface:"road",grip:0.4},
 {shoe:"trainer",surface:"road",grip:0.5},
 {shoe:"trail",surface:"road",grip:0.6},
 {shoe:"spike",surface:"road",grip:0.7},
 {shoe:"fell",surface:"road",grip:0.8},
 {shoe:"hybrid",surface:"road",grip:0.9},
 {shoe:"racer",surface:"trail",grip:0.4},
 {shoe:"trainer",surface:"trail",grip:0.5},
 {shoe:"trail",surface:"trail",grip:0.6},
 {shoe:"spike",surface:"trail",grip:0.7},
 {shoe:"fell",surface:"trail",grip:0.8},
 {shoe:"hybrid",surface:"trail",grip:0.9},
 {shoe:"racer",surface:"track",grip:0.4},
 {shoe:"trainer",surface:"track",grip:0.5},
 {shoe:"trail",surface:"track",grip:0.6},
 {shoe:"spike",surface:"track",grip:0.7},
 {shoe:"fell",surface:"track",grip:0.8},
 {shoe:"hybrid",surface:"track",grip:0.9},
 {shoe:"racer",surface:"grass",grip:0.4},
 {shoe:"trainer",surface:"grass",grip:0.5},
 {shoe:"trail",surface:"grass",grip:0.6},
 {shoe:"spike",surface:"grass",grip:0.7},
 {shoe:"fell",surface:"grass",grip:0.8},
 {shoe:"hybrid",surface:"grass",grip:0.9},
 {shoe:"racer",surface:"mud",grip:0.4},
 {shoe:"trainer",surface:"mud",grip:0.5},
 {shoe:"trail",surface:"mud",grip:0.6},
 {shoe:"spike",surface:"mud",grip:0.7},
 {shoe:"fell",surface:"mud",grip:0.8},
 {shoe:"hybrid",surface:"mud",grip:0.9},
 {shoe:"racer",surface:"snow",grip:0.4},
 {shoe:"trainer",surface:"snow",grip:0.5},
 {shoe:"trail",surface:"snow",grip:0.6},
 {shoe:"spike",surface:"snow",grip:0.7},
 {shoe:"fell",surface:"snow",grip:0.8},
 {shoe:"hybrid",surface:"snow",grip:0.9},
]
