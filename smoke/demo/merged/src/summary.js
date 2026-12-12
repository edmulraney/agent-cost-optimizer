import {findRunner} from './runners.js'
import {findCourse} from './courses.js'
import {predictSeconds} from './pace.js'
import {climbPenalty} from './elevation.js'
import {weatherFactor} from './weather.js'
import {formatTime,formatDistance} from './format.js'
import {surfaceFactor} from './surface.js'
import {findClub} from './clubs.js'

// A runner's predicted result on a course, as one line of text.
export function raceSummary(runnerId,courseId){
 const runner=findRunner(runnerId)
 if(!runner)throw new Error('Unknown runner '+runnerId)
 const course=findCourse(courseId)
 if(!course)throw new Error('Unknown course '+courseId)
 const seconds=Math.round(predictSeconds(runner,course.distanceKm)*climbPenalty(course.elevationM,course.distanceKm)*weatherFactor(course.month)*surfaceFactor(course.surface))
 return runner.name+' ('+findClub(runner.club).code+') · '+course.name+' · '+formatDistance(course.distanceKm)+' · '+formatTime(seconds)
}
