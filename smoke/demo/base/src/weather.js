// The cost of the weather.
//
// The functions come first. The reference data below them is generated and does not need to be read or changed.

// Returns the factor to multiply a time by for a race held in this month (1 for January).
// Spring and autumn are fastest. High summer costs 4%.
export function weatherFactor(month){
 return [1.02,1.02,1.01,1,1,1.02,1.04,1.04,1.01,1,1.01,1.02][month-1]
}

// Returns the usual temperature in a town in a month, in degrees Celsius, or undefined.
export function usualTemperature(town,month){
 return normals.find(n=>n.town===town&&n.month===month)?.celsius
}

// ---------------------------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------------------------
export const normals=[
 {town:"Ashby",month:1,celsius:-4,rainDays:4,humidity:55},
 {town:"Brook",month:1,celsius:-3.8,rainDays:11,humidity:68},
 {town:"Carrow",month:1,celsius:-3.6,rainDays:4,humidity:81},
 {town:"Dunmore",month:1,celsius:-3.4,rainDays:11,humidity:59},
 {town:"Eastfield",month:1,celsius:-3.2,rainDays:4,humidity:72},
 {town:"Fenwick",month:1,celsius:-3,rainDays:11,humidity:85},
 {town:"Glenholm",month:1,celsius:-2.8,rainDays:4,humidity:63},
 {town:"Harrow",month:1,celsius:-2.6,rainDays:11,humidity:76},
 {town:"Inver",month:1,celsius:-2.4,rainDays:4,humidity:89},
 {town:"Jarrow",month:1,celsius:-2.2,rainDays:11,humidity:67},
 {town:"Kelso",month:1,celsius:-2,rainDays:4,humidity:80},
 {town:"Lynton",month:1,celsius:-1.8,rainDays:11,humidity:58},
 {town:"Marlow",month:1,celsius:-1.6,rainDays:4,humidity:71},
 {town:"Norden",month:1,celsius:-1.4,rainDays:11,humidity:84},
 {town:"Oakham",month:1,celsius:-1.2,rainDays:4,humidity:62},
 {town:"Penrith",month:1,celsius:-1,rainDays:11,humidity:75},
 {town:"Quarry",month:1,celsius:-0.8,rainDays:4,humidity:88},
 {town:"Ripon",month:1,celsius:-0.6,rainDays:11,humidity:66},
 {town:"Selby",month:1,celsius:-0.4,rainDays:4,humidity:79},
 {town:"Thirsk",month:1,celsius:-0.2,rainDays:11,humidity:57},
 {town:"Ashby",month:2,celsius:-2.7,rainDays:4,humidity:70},
 {town:"Brook",month:2,celsius:-2.5,rainDays:11,humidity:83},
 {town:"Carrow",month:2,celsius:-2.3,rainDays:4,humidity:61},
 {town:"Dunmore",month:2,celsius:-2.1,rainDays:11,humidity:74},
 {town:"Eastfield",month:2,celsius:-1.9,rainDays:4,humidity:87},
 {town:"Fenwick",month:2,celsius:-1.7,rainDays:11,humidity:65},
 {town:"Glenholm",month:2,celsius:-1.5,rainDays:4,humidity:78},
 {town:"Harrow",month:2,celsius:-1.3,rainDays:11,humidity:56},
 {town:"Inver",month:2,celsius:-1.1,rainDays:4,humidity:69},
 {town:"Jarrow",month:2,celsius:-0.9,rainDays:11,humidity:82},
 {town:"Kelso",month:2,celsius:-0.7,rainDays:4,humidity:60},
 {town:"Lynton",month:2,celsius:-0.5,rainDays:11,humidity:73},
 {town:"Marlow",month:2,celsius:-0.3,rainDays:4,humidity:86},
 {town:"Norden",month:2,celsius:-0.1,rainDays:11,humidity:64},
 {town:"Oakham",month:2,celsius:0.1,rainDays:4,humidity:77},
 {town:"Penrith",month:2,celsius:0.3,rainDays:11,humidity:55},
 {town:"Quarry",month:2,celsius:0.5,rainDays:4,humidity:68},
 {town:"Ripon",month:2,celsius:0.7,rainDays:11,humidity:81},
 {town:"Selby",month:2,celsius:0.9,rainDays:4,humidity:59},
 {town:"Thirsk",month:2,celsius:1.1,rainDays:11,humidity:72},
 {town:"Ashby",month:3,celsius:1,rainDays:4,humidity:85},
 {town:"Brook",month:3,celsius:1.2,rainDays:11,humidity:63},
 {town:"Carrow",month:3,celsius:1.4,rainDays:4,humidity:76},
 {town:"Dunmore",month:3,celsius:1.6,rainDays:11,humidity:89},
 {town:"Eastfield",month:3,celsius:1.8,rainDays:4,humidity:67},
 {town:"Fenwick",month:3,celsius:2,rainDays:11,humidity:80},
 {town:"Glenholm",month:3,celsius:2.2,rainDays:4,humidity:58},
 {town:"Harrow",month:3,celsius:2.4,rainDays:11,humidity:71},
 {town:"Inver",month:3,celsius:2.6,rainDays:4,humidity:84},
 {town:"Jarrow",month:3,celsius:2.8,rainDays:11,humidity:62},
 {town:"Kelso",month:3,celsius:3,rainDays:4,humidity:75},
 {town:"Lynton",month:3,celsius:3.2,rainDays:11,humidity:88},
 {town:"Marlow",month:3,celsius:3.4,rainDays:4,humidity:66},
 {town:"Norden",month:3,celsius:3.6,rainDays:11,humidity:79},
 {town:"Oakham",month:3,celsius:3.8,rainDays:4,humidity:57},
 {town:"Penrith",month:3,celsius:4,rainDays:11,humidity:70},
 {town:"Quarry",month:3,celsius:4.2,rainDays:4,humidity:83},
 {town:"Ripon",month:3,celsius:4.4,rainDays:11,humidity:61},
 {town:"Selby",month:3,celsius:4.6,rainDays:4,humidity:74},
 {town:"Thirsk",month:3,celsius:4.8,rainDays:11,humidity:87},
]
