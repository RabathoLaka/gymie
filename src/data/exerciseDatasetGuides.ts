/**
 * Novice-friendly exercise descriptors, step-by-step form instructions, and machine setup guides.
 * Enriched with verified English descriptors (target muscles, secondary muscles, and step-by-step
 * execution cues) from hasaneyldrm/exercises-dataset alongside beginner-friendly machine setup
 * and breathing coaching. Never replaces Gymie's existing exercises or 36 Codex MP4 videos.
 */

export interface ExerciseDatasetGuide {
  /** Verified reference ID from hasaneyldrm/exercises-dataset when an exact match exists */
  datasetRefId?: string;
  targetMuscle: string;
  secondaryMuscles: string[];
  /** Plain UK English summary of what the movement does and why novices use it */
  overview: string;
  /** Step-by-step machine, bench, cable, or bar setup before your first rep */
  machineSetup: string[];
  /** Clear, numbered step-by-step instructions */
  howToSteps: string[];
  /** Simple breathing rhythm cue */
  breathingCue: string;
  /** Practical beginner tip (starting weight, comfort check, or safety advice) */
  noviceTip: string;
  /** Common form mistakes to avoid */
  commonMistakes: string[];
}

export const EXERCISE_DATASET_GUIDES: Record<string, ExerciseDatasetGuide> = {
  'ex-1': {
    datasetRefId: '0043',
    targetMuscle: 'Quadriceps & Glutes',
    secondaryMuscles: ['Hamstrings', 'Calves', 'Core'],
    overview:
      'A foundational lower-body strength lift that builds leg strength, hip stability, and core bracing.',
    machineSetup: [
      'Set the squat rack J-hooks to mid-chest height so you can unrack without going on tiptoes.',
      'Place safety arms or spotter bars just below your lowest squat depth.',
      'Slide weight plates on evenly and lock both barbell collars before lifting.',
    ],
    howToSteps: [
      'Rest the barbell across your upper traps (not your neck) and grip just outside shoulder width.',
      'Take one step back, set your feet shoulder-width apart with toes turned slightly outward.',
      'Brace your stomach, keep your chest proud, and bend your knees and hips together as if sitting back into a chair.',
      'Lower with control until your thighs are roughly parallel to the floor, keeping knees tracking over middle toes.',
      'Drive evenly through your whole foot to stand tall, extending hips and knees smoothly.',
    ],
    breathingCue: 'Take a deep breath into your belly at the top, hold it through the descent, and exhale as you drive past the sticking point.',
    noviceTip: 'Start with an empty 20 kg barbell (or goblet squat first) until your heels stay flat and depth feels comfortable.',
    commonMistakes: [
      'Letting knees collapse inward as you stand up.',
      'Heels lifting off the floor because weight shifts onto the toes.',
      'Setting the rack hooks too high so you have to tiptoe to re-rack.',
    ],
  },
  'ex-2': {
    datasetRefId: '0085',
    targetMuscle: 'Hamstrings & Glutes',
    secondaryMuscles: ['Lower Back', 'Forearms', 'Core'],
    overview:
      'A controlled hip-hinge lift that strengthens the entire back of your legs and teaches safe bending mechanics.',
    machineSetup: [
      'Set barbell pins at mid-thigh height in a rack (or deadlift the bar smoothly from the floor with a flat back).',
      'Use an overhand grip slightly wider than shoulder width and secure collars on both ends.',
      'Stand with feet hip-width apart and toes pointing straight ahead.',
    ],
    howToSteps: [
      'Hold the bar against your upper thighs with a slight, soft bend in your knees.',
      'Push your hips straight back toward the wall behind you while keeping your spine long and flat.',
      'Slide the bar closely down the front of your thighs and shins until you feel a clear stretch in your hamstrings (usually just below the knees).',
      'Pause briefly, then drive your hips forward smoothly to stand tall and squeeze your glutes.',
    ],
    breathingCue: 'Inhale and brace before hinging back; exhale steadily as you drive your hips forward to stand.',
    noviceTip: 'Stop lowering as soon as your hips stop moving backward — going lower just rounds your lower back.',
    commonMistakes: [
      'Turning the hinge into a squat by bending the knees too much.',
      'Letting the barbell drift forward away from your legs.',
      'Leaning far backward at the top instead of simply standing tall.',
    ],
  },
  'ex-3': {
    datasetRefId: '0314',
    targetMuscle: 'Upper Chest',
    secondaryMuscles: ['Front Shoulders', 'Triceps'],
    overview:
      'An incline pressing movement that builds upper chest strength and shoulder stability with independent arms.',
    machineSetup: [
      'Adjust an adjustable bench to a 30-degree incline (usually the second or third notch up from flat).',
      'Check the seat pad is tilted slightly upward so you do not slide down during the set.',
      'Sit with dumbbells resting upright on your thighs, then kick them gently up to shoulder height as you lie back.',
    ],
    howToSteps: [
      'Plant both feet flat on the floor and rest your head and shoulder blades comfortably on the backrest.',
      'Press the dumbbells smoothly up above your upper chest with wrists stacked directly over forearms.',
      'Lower the weights slowly over 2–3 seconds toward the outer sides of your upper chest, elbows angled around 45 degrees.',
      'Press back up cleanly without clanging the dumbbells together at the top.',
    ],
    breathingCue: 'Inhale as you lower the dumbbells to your chest; exhale steadily as you press them up.',
    noviceTip: 'If you feel pinching in the front of your shoulder, lower the bench angle by one notch to 30 degrees.',
    commonMistakes: [
      'Setting the bench too steep (60+ degrees), which turns it into a shoulder press.',
      'Flaring elbows straight out at 90 degrees to your torso.',
      'Dropping the dumbbells too fast without control.',
    ],
  },
  'ex-4': {
    datasetRefId: '0841',
    targetMuscle: 'Lats (Upper Back)',
    secondaryMuscles: ['Biceps', 'Forearms', 'Rear Delts'],
    overview:
      'An upper-body pulling staple that develops back width, arm strength, and grip endurance.',
    machineSetup: [
      'Step up onto the rig platform or use an assisted pull-up machine (or resistance band) if bodyweight reps feel too heavy.',
      'Grip the bar slightly wider than shoulder width with palms facing away from you.',
      'If adding weight, secure a dip belt comfortably around your hips before grabbing the bar.',
    ],
    howToSteps: [
      'Hang with straight arms, then gently draw your shoulder blades down away from your ears.',
      'Pull your elbows down toward your pockets while lifting your chest toward the bar.',
      'Pause briefly when your chin clears the bar or your collarbone approaches the bar.',
      'Lower yourself slowly all the way back to a controlled hang before the next rep.',
    ],
    breathingCue: 'Exhale as you pull up toward the bar; inhale steadily as you lower under control.',
    noviceTip: 'Beginners can start on the assisted pull-up machine (more counterweight = easier) or use Lat Pulldown until ready.',
    commonMistakes: [
      'Kicking or swinging the legs to heave your chin over the bar.',
      'Stopping halfway down instead of using a full controlled range.',
      'Shrugging shoulders up toward your ears throughout the pull.',
    ],
  },
  'ex-5': {
    targetMuscle: 'Quadriceps & Glutes',
    secondaryMuscles: ['Hamstrings', 'Adductors', 'Core'],
    overview:
      'A single-leg strength exercise that fixes left-to-right imbalances and loads the glutes and quads without heavy spinal pressure.',
    machineSetup: [
      'Stand about two shoe-lengths in front of a flat bench (or a Bulgarian split squat roller stand).',
      'Rest the top of your back foot lightly on the bench behind you — most of your weight stays on the front leg.',
      'Start with bodyweight to find your balance spot before holding dumbbells at your sides.',
    ],
    howToSteps: [
      'Keep your front foot flat on the floor and take a slight, natural forward lean with your torso.',
      'Lower your back knee straight down toward the floor while bending your front knee.',
      'Pause softly near the bottom with your front thigh roughly parallel to the ground.',
      'Push firmly through the middle of your front foot to stand tall, then repeat all reps before switching legs.',
    ],
    breathingCue: 'Inhale as you lower down; exhale as you drive up through your front leg.',
    noviceTip: 'If you wobble, widen your front foot slightly to the side (like standing on train tracks, not a tightrope).',
    commonMistakes: [
      'Placing feet directly in one straight line, making balance unnecessarily difficult.',
      'Pushing mostly off the back foot instead of driving through the front leg.',
      'Standing too close to the bench so the front heel lifts.',
    ],
  },
  'ex-6': {
    targetMuscle: 'Glutes',
    secondaryMuscles: ['Hamstrings', 'Core'],
    overview:
      'One of the highest-output glute exercises, building strong hip extension with minimal lower-back strain.',
    machineSetup: [
      'Place a padded barbell pad around the centre of the bar so it sits comfortably across your hip crease.',
      'Position a sturdy weight bench (about knee height) against a wall or rack so it cannot slide backward.',
      'Sit on the floor with your upper back (just below shoulder blades) resting on the bench edge and feet flat.',
    ],
    howToSteps: [
      'Roll the padded bar over your legs into your hip crease and hold it steady with both hands.',
      'Set your feet flat so your shins will be vertical at the top of the lift.',
      'Keep your chin tucked slightly toward your chest, brace your core, and drive through your heels to lift your hips.',
      'Squeeze your glutes firmly at the top for 1 full second (body forms a flat tabletop), then lower under control.',
    ],
    breathingCue: 'Inhale at the bottom; exhale as you drive your hips up and squeeze at the top.',
    noviceTip: 'Keep your gaze forward toward the wall in front of you — looking up at the ceiling often causes lower-back arching.',
    commonMistakes: [
      'Placing feet too close (works mostly quads) or too far away (works mostly hamstrings).',
      'Over-arching the lower back at the top instead of tilting the pelvis and squeezing the glutes.',
      'Forgetting a barbell pad, which makes the bar uncomfortable on the hips.',
    ],
  },
  'ex-7': {
    targetMuscle: 'Shoulders',
    secondaryMuscles: ['Triceps', 'Upper Chest', 'Core'],
    overview:
      'A classic standing pressing movement that builds strong shoulders and teaches full-body stability.',
    machineSetup: [
      'Set rack hooks at collarbone height so you can unrack straight forward cleanly.',
      'Grip the bar just outside shoulder width with wrists stacked upright over your elbows.',
      'Step back with feet hip-width apart and brace both your glutes and stomach.',
    ],
    howToSteps: [
      'Start with the bar resting lightly at your upper chest/collarbone and elbows slightly in front of the bar.',
      'Tuck your chin back slightly out of the bar path and press straight overhead.',
      'As the bar passes your forehead, gently shift your head through so the bar finishes stacked over your mid-foot.',
      'Lower slowly back to your collarbone under full control before starting the next rep.',
    ],
    breathingCue: 'Inhale and brace before pressing; exhale once the bar passes your forehead.',
    noviceTip: 'Use light weights first or try the Machine Shoulder Press if keeping your lower back still feels tricky.',
    commonMistakes: [
      'Leaning far backward and turning the lift into a standing incline press.',
      'Letting wrists bend all the way back under the bar.',
      'Pressing the bar out in front of your face instead of straight up.',
    ],
  },
  'ex-8': {
    datasetRefId: '0327',
    targetMuscle: 'Mid-Back & Rhomboids',
    secondaryMuscles: ['Lats', 'Rear Delts', 'Biceps'],
    overview:
      'A beginner-friendly back exercise where the bench supports your chest so your lower back stays completely relaxed.',
    machineSetup: [
      'Set an adjustable bench to a 30–45 degree incline.',
      'Place two dumbbells on the floor right beside the front edge of the bench.',
      'Lie chest-down on the pad with your toes braced firmly on the floor and head clear of the top edge.',
    ],
    howToSteps: [
      'Pick up the dumbbells with palms facing each other and let your arms hang straight down.',
      'Lead with your elbows and pull the dumbbells up toward your lower ribs/hips.',
      'Squeeze your shoulder blades gently together at the top for 1 second without lifting your chest off the pad.',
      'Lower the weights slowly until your arms are fully extended again.',
    ],
    breathingCue: 'Exhale as you pull your elbows back; inhale as you lower the weights slowly.',
    noviceTip: 'Think about pulling with your elbows rather than curling with your hands so your back does the work.',
    commonMistakes: [
      'Lifting your chest off the bench to swing heavier weights up.',
      'Shrugging your shoulders up toward your ears.',
      'Dropping the dumbbells rapidly on the way down.',
    ],
  },
  'ex-9': {
    datasetRefId: '0178',
    targetMuscle: 'Side Shoulders (Lateral Delts)',
    secondaryMuscles: ['Upper Traps', 'Forearms'],
    overview:
      'A smooth cable isolation movement that keeps steady tension on the side of your shoulders from bottom to top.',
    machineSetup: [
      'Set the cable pulley to the lowest notch (or hip height for a smoother resistance curve) and clip on a single D-handle.',
      'Choose a light pin weight — lateral raises respond best to strict control, not heavy swinging.',
      'Stand side-on to the cable tower and hold the handle in the hand farthest from the machine.',
    ],
    howToSteps: [
      'Hold the cable frame lightly with your free hand for stability and stand tall.',
      'Keep a very soft bend in your working elbow and sweep your arm outward and slightly forward.',
      'Raise your arm until your hand reaches roughly shoulder height, pausing briefly.',
      'Lower the handle slowly back across your front thigh without letting the weight stack slam.',
    ],
    breathingCue: 'Exhale as you raise the handle; inhale slowly as you lower it back down.',
    noviceTip: 'Start on the very lightest pin or two — good form with 2.5–5 kg builds much better shoulders than swinging heavy weight.',
    commonMistakes: [
      'Shrugging the shoulder up toward the ear as the arm rises.',
      'Swinging the torso sideways to get the weight moving.',
      'Raising the arm well above shoulder height.',
    ],
  },
  'ex-11': {
    targetMuscle: 'Rear Shoulders & Upper Back',
    secondaryMuscles: ['Rotator Cuff', 'Mid-Traps'],
    overview:
      'A posture-friendly cable pull that strengthens the back of your shoulders and helps keep your shoulder joints healthy.',
    machineSetup: [
      'Clip the double-ended rope attachment onto a cable pulley set roughly at upper-chest to eye height.',
      'Select a light-to-moderate weight on the stack.',
      'Grip the rope ends with thumbs pointing back toward your face and step back two paces so the cable has tension.',
    ],
    howToSteps: [
      'Stand in a staggered athletic stance (one foot slightly back) so the cable does not pull you forward.',
      'Pull the centre of the rope straight toward your forehead while gently pulling the rope ends apart.',
      'Finish with elbows high and hands rotating slightly back beside your ears, pausing for 1 second.',
      'Return your arms slowly forward with full control.',
    ],
    breathingCue: 'Exhale as you pull the rope toward your forehead; inhale as you extend back.',
    noviceTip: 'Keep the weight light enough that you can pause for a full second at the back without leaning way backward.',
    commonMistakes: [
      'Loading too much weight and leaning your whole body back to pull it.',
      'Pulling toward your chest or stomach instead of toward your face/forehead.',
      'Letting the weight stack drop quickly between reps.',
    ],
  },
  'ex-12': {
    datasetRefId: '1627',
    targetMuscle: 'Biceps',
    secondaryMuscles: ['Forearms', 'Brachialis'],
    overview:
      'A supported arm curl where the angled pad stops body swinging so your biceps do every bit of the work.',
    machineSetup: [
      'Adjust the preacher bench seat height so your armpits rest comfortably over the top edge of the angled pad.',
      'Load light plates evenly onto an EZ-bar (the wavy bar) and clip on collars.',
      'Sit down with feet flat and take an underhand grip on the inner angled sections of the bar.',
    ],
    howToSteps: [
      'Rest the backs of your upper arms firmly against the sloped pad.',
      'Curl the bar smoothly upward toward your shoulders while keeping your elbows anchored.',
      'Squeeze your biceps at the top without letting the bar rest vertically over your elbows.',
      'Lower the bar slowly to a nearly straight arm (stop just short of locking the elbow harshly).',
    ],
    breathingCue: 'Exhale as you curl the bar up; inhale steadily as you lower it down.',
    noviceTip: 'Never snap or bounce out of the bottom of a preacher curl — keep the last few centimetres slow and controlled.',
    commonMistakes: [
      'Lifting your elbows or armpits off the pad to hoist the weight.',
      'Dropping the bar rapidly into locked elbows.',
      'Curling your wrists backward instead of keeping them straight.',
    ],
  },
  'ex-13': {
    datasetRefId: '0194',
    targetMuscle: 'Triceps (Long Head)',
    secondaryMuscles: ['Core', 'Shoulders'],
    overview:
      'An overhead cable extension that gives the back of your upper arms a deep stretch and smooth tension.',
    machineSetup: [
      'Attach the rope handle to a cable pulley set at hip or chest height (or high pulley if facing away).',
      'Select a light-to-moderate pin weight, grab the rope with both hands, and step forward facing away from the tower.',
      'Stagger one foot ahead of the other and lean slightly forward with your ribs braced.',
    ],
    howToSteps: [
      'Raise your hands behind your head with elbows bent and pointed forward/upward.',
      'Keeping your upper arms steady, straighten your elbows smoothly forward and upward.',
      'Split the rope handles slightly apart at full extension to squeeze your triceps.',
      'Bend your elbows slowly to lower the rope back behind your head into a comfortable stretch.',
    ],
    breathingCue: 'Exhale as you straighten your arms; inhale slowly as you lower behind your head.',
    noviceTip: 'Keep your ribs tucked down so your lower back does not arch when extending your arms.',
    commonMistakes: [
      'Letting your elbows flare wide out to the sides on every rep.',
      'Arching the lower back excessively under heavy weight.',
      'Moving your whole shoulder forward instead of pivoting only at the elbow.',
    ],
  },
  'ex-14': {
    datasetRefId: '0011',
    targetMuscle: 'Lower Abs & Core',
    secondaryMuscles: ['Hip Flexors', 'Forearms'],
    overview:
      'A hanging core exercise that builds abdominal strength and grip control without straining your neck.',
    machineSetup: [
      'Use a pull-up bar (or a Captain’s Chair forearm pad station if your grip tires quickly).',
      'Grip the bar shoulder-width apart with palms facing forward and settle into a still hang.',
    ],
    howToSteps: [
      'Stop any swinging first by gently tightening your stomach and glutes.',
      'Curl your knees up toward your chest while rounding your lower pelvis slightly upward.',
      'Pause for 1 second at the top so your abs — not momentum — hold the position.',
      'Lower your legs slowly back down without swinging behind you.',
    ],
    breathingCue: 'Exhale firmly as you curl your knees up; inhale smoothly as you lower them.',
    noviceTip: 'If your hands slip before your abs tire, use the forearm-supported vertical knee raise station instead.',
    commonMistakes: [
      'Swinging the legs wildly using momentum.',
      'Only lifting knees to hip height without curling the pelvis.',
      'Dropping the legs fast at the bottom.',
    ],
  },
  'bb-bench': {
    datasetRefId: '0025',
    targetMuscle: 'Chest (Pectorals)',
    secondaryMuscles: ['Triceps', 'Front Shoulders'],
    overview:
      'The cornerstone flat chest pressing lift for building upper-body pushing strength.',
    machineSetup: [
      'Lie on the flat bench with your eyes positioned directly underneath the barbell.',
      'Set safety arms just above your chest level if benching without a spotter, and clip collars on both sides.',
      'Grip the bar evenly slightly wider than shoulder width using the knurling rings as a guide.',
    ],
    howToSteps: [
      'Plant both feet flat on the floor and gently pinch your shoulder blades together into the pad.',
      'Unrack the bar with straight arms and bring it cleanly over your mid-chest.',
      'Lower the bar slowly to your lower chest/sternum with elbows angled about 45 degrees from your ribs.',
      'Touch lightly without bouncing, then drive the bar smoothly back up above your shoulders.',
    ],
    breathingCue: 'Inhale and brace as you lower the bar; exhale steadily as you press back to lockout.',
    noviceTip: 'Always check both sides have equal plates before unracking, or start with Dumbbell Bench Press to build confidence.',
    commonMistakes: [
      'Bouncing the barbell off the chest.',
      'Lifting your hips off the bench during heavy reps.',
      'Flaring elbows wide to 90 degrees instead of tucking them slightly.',
    ],
  },
  'bb-deadlift': {
    datasetRefId: '0032',
    targetMuscle: 'Glutes, Hamstrings & Back',
    secondaryMuscles: ['Quadriceps', 'Core', 'Forearms'],
    overview:
      'A full-body strength lift that teaches you to pick heavy loads safely off the floor using your legs and hips.',
    machineSetup: [
      'Load bumper plates (or 20 kg plates) so the bar sits at standard mid-shin height, and secure collars.',
      'Stand with feet hip-width apart and the bar positioned directly over the middle of your shoelaces.',
      'Hinge down to grip the bar just outside your knees with straight arms.',
    ],
    howToSteps: [
      'Bring your shins forward lightly until they touch the bar, lift your chest slightly, and flatten your back.',
      'Take a big belly breath and pull gentle upward tension ("pull the slack") into the bar before it leaves the floor.',
      'Push the floor away with your legs while keeping the bar gliding close up your shins and thighs.',
      'Stand tall by squeezing your glutes at the top, then hinge hips back first to lower the bar under control.',
    ],
    breathingCue: 'Inhale and brace before each rep on the floor; exhale near the top or once the bar returns to the floor.',
    noviceTip: 'Reset for 1 second on the floor between every rep — deadlifts are meant to start from a dead stop.',
    commonMistakes: [
      'Jerking the bar off the floor with rounded lower back.',
      'Starting with the bar too far forward over your toes.',
      'Leaning backward at the top instead of standing straight.',
    ],
  },
  'db-bench': {
    datasetRefId: '0289',
    targetMuscle: 'Chest (Pectorals)',
    secondaryMuscles: ['Triceps', 'Front Shoulders'],
    overview:
      'A beginner-friendly chest press that lets your shoulders and wrists move along a natural, comfortable path.',
    machineSetup: [
      'Choose a flat bench and sit on the edge with a dumbbell upright on each knee.',
      'As you lie back, use your thighs to gently lift the dumbbells to chest height.',
      'Plant feet firmly flat on the floor with shoulder blades resting flat against the bench.',
    ],
    howToSteps: [
      'Press both dumbbells straight up over your mid-chest with wrists straight.',
      'Lower the dumbbells slowly to the outer edges of your chest with elbows angled around 45 degrees.',
      'Pause briefly once you feel a comfortable chest stretch.',
      'Press smoothly back up until arms are straight without slamming the weights together.',
    ],
    breathingCue: 'Inhale on the way down; exhale steadily as you press up.',
    noviceTip: 'When finished, bring the dumbbells back to your thighs as you sit up rather than dropping them straight onto the floor.',
    commonMistakes: [
      'Clanging the dumbbells together at the top and losing control.',
      'Letting elbows drop straight out in line with the shoulders.',
      'Rushing the lowering half of the rep.',
    ],
  },
  'mach-chest': {
    datasetRefId: '0577',
    targetMuscle: 'Chest (Pectorals)',
    secondaryMuscles: ['Front Shoulders', 'Triceps'],
    overview:
      'A guided machine chest press — ideal for beginners to feel the chest working safely with zero balancing required.',
    machineSetup: [
      'Adjust the seat pin so the machine handles line up directly with the middle of your chest (not your shoulders or neck).',
      'Insert the weight stack pin into a light starting plate to test the first 2–3 reps.',
      'If the machine has a foot pedal, press it down to bring the handles slightly forward before grabbing them.',
    ],
    howToSteps: [
      'Sit tall with your head, upper back, and hips pressed comfortably against the backrest.',
      'Grip the handles firmly with wrists straight and release the foot pedal (if fitted).',
      'Press the handles forward smoothly until your arms are nearly straight (avoid snapping your elbows).',
      'Return the handles slowly over 2–3 seconds until you feel a comfortable stretch across your chest.',
    ],
    breathingCue: 'Exhale as you push the handles forward; inhale smoothly as you bring them back.',
    noviceTip: 'Seat height is everything on this machine — if your shoulders feel strained, raise the seat by one or two holes.',
    commonMistakes: [
      'Setting the seat too low so the handles sit up by your collarbones.',
      'Rounding your shoulders forward off the pad at the end of the push.',
      'Letting the weight plates slam together between reps.',
    ],
  },
  'pec-deck': {
    datasetRefId: '0596',
    targetMuscle: 'Inner & Mid Chest',
    secondaryMuscles: ['Front Shoulders'],
    overview:
      'A guided chest fly machine that isolates the pectoral muscles with steady, joint-friendly resistance.',
    machineSetup: [
      'Adjust the seat height so the handles sit level with your mid-chest when your arms are out to the sides.',
      'Check the overhead pivot pins (above your head) so the arms start roughly in line with your body — not too far behind you.',
      'Pick a light pin weight on the stack before sitting back against the pad.',
    ],
    howToSteps: [
      'Sit upright with your back flat on the pad, feet planted, and shoulder blades relaxed down.',
      'Grab the handles with a gentle, fixed bend in your elbows (like hugging a big tree).',
      'Bring your forearms smoothly together in front of your chest and squeeze for 1 second.',
      'Open your arms back slowly with control until you feel a comfortable stretch across the chest.',
    ],
    breathingCue: 'Exhale as you bring the handles together; inhale slowly as they open back out.',
    noviceTip: 'Keep the same slight elbow bend from start to finish — do not turn the fly into a press.',
    commonMistakes: [
      'Setting the starting range too far back, which pinches the front of the shoulder.',
      'Shrugging the shoulders up toward the ears as the hands meet.',
      'Letting the weight stack crash down at the start of every rep.',
    ],
  },
  'push-up': {
    datasetRefId: '0662',
    targetMuscle: 'Chest (Pectorals)',
    secondaryMuscles: ['Triceps', 'Front Shoulders', 'Core'],
    overview:
      'A classic anywhere bodyweight press that trains chest, arms, and core stability together.',
    machineSetup: [
      'Use a clear patch of floor or mat; if full floor push-ups feel too heavy, place your hands on a sturdy weight bench (incline push-up).',
      'Place hands slightly wider than shoulder width with fingers spread comfortably.',
    ],
    howToSteps: [
      'Form one straight plank line from your head to your heels by tightening your stomach and glutes.',
      'Lower your chest smoothly toward the floor while letting elbows angle back at roughly 45 degrees.',
      'Pause softly when your chest hovers just above the floor.',
      'Push the floor away cleanly until your arms are straight again.',
    ],
    breathingCue: 'Inhale as you lower your chest; exhale smoothly as you push back up.',
    noviceTip: 'Incline push-ups (hands on a bench or barbell in a rack) keep full plank alignment and build strength faster than knee push-ups.',
    commonMistakes: [
      'Letting the hips sag downward toward the floor.',
      'Dropping your head forward to reach the ground early.',
      'Flaring elbows wide out into a T-shape.',
    ],
  },
  'arnold-press': {
    datasetRefId: '2137',
    targetMuscle: 'Front & Side Shoulders',
    secondaryMuscles: ['Triceps', 'Upper Chest'],
    overview:
      'A rotating dumbbell shoulder press that works the front and side of the shoulders through a smooth arc.',
    machineSetup: [
      'Set an adjustable bench fully upright (or one notch back from 90 degrees for comfort).',
      'Sit tall with your back pressed against the pad and feet planted firmly on the floor.',
    ],
    howToSteps: [
      'Hold two dumbbells at chin height in front of you with your palms facing toward your face.',
      'As you press upward, smoothly rotate your wrists outward so your palms face forward by the top.',
      'Finish with arms nearly straight overhead without arching your lower back off the pad.',
      'Reverse the rotation cleanly as you lower the dumbbells back in front of your shoulders.',
    ],
    breathingCue: 'Exhale as you rotate and press overhead; inhale smoothly as you lower back in front.',
    noviceTip: 'Choose a slightly lighter pair of dumbbells than your normal shoulder press — the rotation adds extra work.',
    commonMistakes: [
      'Arching the lower back away from the seat pad.',
      'Rushing the wrist rotation before the dumbbells clear shoulder height.',
      'Shrugging the neck tense at the top.',
    ],
  },
  'mach-ohp': {
    datasetRefId: '0603',
    targetMuscle: 'Shoulders (Deltoids)',
    secondaryMuscles: ['Triceps', 'Upper Chest'],
    overview:
      'A stable seated shoulder press machine that guides the path cleanly overhead so beginners can focus on smooth pushing.',
    machineSetup: [
      'Adjust the seat pin so the handles start level with your ears or upper shoulders.',
      'Select a light starting weight on the stack — neutral (palms-in) handles are often kinder on beginners’ shoulders.',
      'Sit with your lower back and shoulder blades resting against the backrest and feet flat.',
    ],
    howToSteps: [
      'Grip the handles evenly with wrists stacked straight over your forearms.',
      'Keep your ribs down and press smoothly upward until arms are almost fully extended.',
      'Pause briefly at the top without locking the elbows aggressively.',
      'Lower the handles slowly back to ear height without letting the weight stack clank.',
    ],
    breathingCue: 'Exhale as you press upward; inhale steadily as you lower the handles.',
    noviceTip: 'If your machine offers two handle grips, try the palms-facing-each-other neutral grip first for maximum shoulder comfort.',
    commonMistakes: [
      'Setting the seat too high so your range of motion is cut in half.',
      'Pushing your chin forward or lifting your hips off the seat.',
      'Dropping the weight fast between reps.',
    ],
  },
  'db-lat-raise': {
    datasetRefId: '0334',
    targetMuscle: 'Side Shoulders (Lateral Delts)',
    secondaryMuscles: ['Upper Traps'],
    overview:
      'A classic dumbbell exercise that shapes and strengthens the side of your shoulders.',
    machineSetup: [
      'Pick a light pair of dumbbells (often 2–6 kg for beginners) and stand tall with space on both sides.',
      'Rest the dumbbells lightly against the outer sides of your thighs with palms facing inward.',
    ],
    howToSteps: [
      'Keep a soft bend in your elbows and stand tall with your core lightly braced.',
      'Raise both arms out to the sides (slightly angled forward about 20 degrees) up to shoulder height.',
      'Pause briefly at shoulder height with wrists relaxed and flat.',
      'Lower the dumbbells slowly over 2–3 seconds back to your sides.',
    ],
    breathingCue: 'Exhale gently as you raise your arms; inhale slowly as you lower them.',
    noviceTip: 'Imagine pushing the dumbbells out toward the side walls rather than lifting them straight up — this stops your traps taking over.',
    commonMistakes: [
      'Using heavy weights and swinging your hips to fling them up.',
      'Shrugging shoulders up toward your ears.',
      'Raising the hands higher than your shoulders.',
    ],
  },
  'lat-pulldown': {
    datasetRefId: '0198',
    targetMuscle: 'Lats (Upper Back)',
    secondaryMuscles: ['Biceps', 'Mid-Back', 'Forearms'],
    overview:
      'One of the best beginner back machines — builds the exact pulling strength needed for pull-ups with adjustable pin weight.',
    machineSetup: [
      'Select a light-to-moderate weight on the stack so you can control the full pull.',
      'Adjust the thigh pad down snugly over your knees so the cable does not lift you off the seat.',
      'Stand briefly to grip the wide bar slightly wider than shoulder width, then sit down smoothly and tuck legs under the pad.',
    ],
    howToSteps: [
      'Sit tall with a slight 10-degree backward lean and arms extended straight overhead.',
      'First pull your shoulder blades gently down, then drive your elbows straight down toward your ribs.',
      'Bring the bar smoothly down to your upper chest/collarbone and pause for 1 second.',
      'Extend your arms slowly all the way back up until your lats feel a clean stretch.',
    ],
    breathingCue: 'Exhale as you pull the bar down to your chest; inhale as your arms rise slowly.',
    noviceTip: 'Always pull the bar to the front of your collarbone — never behind your neck, which can strain the shoulders.',
    commonMistakes: [
      'Leaning way back almost horizontal to yank heavy weight down.',
      'Forgetting to lock the thigh pad snugly over the thighs.',
      'Pulling with hunched shoulders and only bending the arms.',
    ],
  },
  'cable-row': {
    datasetRefId: '0861',
    targetMuscle: 'Lats & Mid-Back',
    secondaryMuscles: ['Biceps', 'Rear Delts', 'Core'],
    overview:
      'A seated rowing machine movement that builds posture strength across the middle back while keeping tension smooth.',
    machineSetup: [
      'Clip a single D-handle (or V-handle) onto the low cable row pulley and pick a manageable weight.',
      'Place your feet firmly on the footrests with a slight bend in your knees.',
      'Grab the handle and slide back slightly until your spine is upright and the cable has gentle tension.',
    ],
    howToSteps: [
      'Sit tall with chest lifted and resist twisting your torso as you pull.',
      'Draw your elbow straight back past your ribs toward your hip pocket.',
      'Squeeze your shoulder blade back for 1 second without shrugging.',
      'Extend your arm slowly forward into a full reach while keeping your back flat.',
    ],
    breathingCue: 'Exhale as you pull the handle back toward your hip; inhale as you reach forward.',
    noviceTip: 'Keep your torso steady like a statue — rocking wildly back and forth takes work off your back muscles.',
    commonMistakes: [
      'Rounding the lower back forward when reaching for the handle.',
      'Pulling the handle high up toward your armpit with a shrugged shoulder.',
      'Rocking backward on every rep for momentum.',
    ],
  },
  'db-row': {
    datasetRefId: '0293',
    targetMuscle: 'Lats & Rhomboids',
    secondaryMuscles: ['Biceps', 'Rear Delts', 'Forearms'],
    overview:
      'A supported single-arm dumbbell row that builds thick back strength and teaches clean hip and core bracing.',
    machineSetup: [
      'Place one hand and the same-side knee firmly on a flat weight bench for stable support.',
      'Plant your outside foot flat on the floor slightly back so your torso stays flat and parallel to the floor.',
      'Pick up a dumbbell in your free hand and let your arm hang straight toward the floor.',
    ],
    howToSteps: [
      'Keep your back flat and neck relaxed looking down at the bench.',
      'Sweep the dumbbell up and slightly back toward your hip pocket (not straight up to your chest).',
      'Pause briefly at the top with your elbow close to your side.',
      'Lower the dumbbell slowly all the way down into a smooth stretch before the next rep.',
    ],
    breathingCue: 'Exhale as you row the dumbbell toward your hip; inhale as you lower it down.',
    noviceTip: 'Think of your hand as a hook — drive the elbow back toward your pocket to feel your lat engage right away.',
    commonMistakes: [
      'Twisting your whole torso open to heave a heavy dumbbell up.',
      'Curling the dumbbell straight up toward your shoulder.',
      'Dropping the weight fast without controlling the descent.',
    ],
  },
  'db-curl': {
    datasetRefId: '0294',
    targetMuscle: 'Biceps',
    secondaryMuscles: ['Forearms'],
    overview:
      'A straightforward arm-strengthening exercise that builds balanced bicep strength on both sides.',
    machineSetup: [
      'Pick a comfortable pair of dumbbells and stand tall with feet shoulder-width apart.',
      'Let arms hang straight at your sides with palms facing forward (or start neutral and rotate palms up).',
    ],
    howToSteps: [
      'Pin your upper arms gently beside your ribs so your elbows stay in one spot.',
      'Curl the dumbbells smoothly upward toward your shoulders.',
      'Squeeze your biceps briefly at the top without letting your elbows swing far forward.',
      'Lower the dumbbells slowly over 2–3 seconds back to straight arms.',
    ],
    breathingCue: 'Exhale as you curl the weights up; inhale as you lower them slowly.',
    noviceTip: 'If your lower back sways backward to start the rep, drop down by 2 kg so your biceps do all the work.',
    commonMistakes: [
      'Swinging the torso and hips to bounce the dumbbells up.',
      'Cutting the bottom range short instead of straightening your arms.',
      'Shrugging shoulders up at the top of each curl.',
    ],
  },
  'preacher-curl': {
    datasetRefId: '0592',
    targetMuscle: 'Biceps',
    secondaryMuscles: ['Forearms', 'Brachialis'],
    overview:
      'A guided bicep machine that locks your elbows in place so beginners feel the biceps clearly with zero momentum.',
    machineSetup: [
      'Adjust the seat pin so the backs of your armpits sit snugly over the top of the arm pad.',
      'Line your elbow joints up with the machine’s pivot bolt (usually marked with a red dot or axle).',
      'Set a light starting weight on the stack and take an underhand grip on the handles.',
    ],
    howToSteps: [
      'Keep your triceps glued to the pad and chest upright against the edge.',
      'Curl the handles smoothly upward toward your shoulders.',
      'Pause for 1 second at the top to squeeze your biceps firmly.',
      'Lower the handles slowly to near-full extension without letting the stack slam.',
    ],
    breathingCue: 'Exhale as you curl up; inhale smoothly as you lower back down.',
    noviceTip: 'Lining your elbows up with the machine pivot axle keeps the movement smooth and gentle on your elbow joints.',
    commonMistakes: [
      'Sitting too low so your shoulders shrug up over the pad.',
      'Pulling your elbows up off the pad during the curl.',
      'Snapping rapidly into fully locked elbows at the bottom.',
    ],
  },
  'tricep-push': {
    datasetRefId: '0200',
    targetMuscle: 'Triceps',
    secondaryMuscles: ['Forearms', 'Core'],
    overview:
      'A beginner-friendly cable machine exercise that targets the back of the arms with easy weight adjustment.',
    machineSetup: [
      'Move the cable pulley to the highest notch and clip on the double-ended rope attachment.',
      'Select a light-to-moderate weight on the stack and stand facing the tower.',
      'Grip the rope ends, step back slightly, and tuck your elbows tightly against your ribs.',
    ],
    howToSteps: [
      'Lean forward very slightly with your core braced and chest tall.',
      'Keep your upper arms completely still and push the rope handles downward by straightening your elbows.',
      'At the bottom, gently flare the rope ends apart beside your thighs and squeeze for 1 second.',
      'Raise your forearms slowly back up to roughly chest height without letting your elbows drift forward.',
    ],
    breathingCue: 'Exhale as you press the rope down; inhale smoothly as your hands return up.',
    noviceTip: 'If your shoulders roll forward to press the weight down, reduce the pin weight by one plate.',
    commonMistakes: [
      'Leaning your whole body weight over the rope to push heavy weight.',
      'Letting elbows flare out or swing backward and forward.',
      'Rushing short half-reps at the bottom.',
    ],
  },
  'hack-squat': {
    datasetRefId: '0743',
    targetMuscle: 'Quadriceps & Glutes',
    secondaryMuscles: ['Hamstrings', 'Calves'],
    overview:
      'A rail-guided lower-body squat machine that supports your back so you can safely build strong legs.',
    machineSetup: [
      'Load equal plates on both sides of the sled (start light or even empty — the sled itself already has weight).',
      'Step onto the footplate, rest your lower back and shoulders firmly against the pads, and set feet shoulder-width apart.',
      'Stand up slightly to take the weight, then rotate the side safety handles outward to unlock the sled.',
    ],
    howToSteps: [
      'Keep your whole back, hips, and heels pressed firmly into the pads and footplate.',
      'Bend your knees smoothly to lower down under control until your thighs are at least parallel to the footplate.',
      'Pause briefly at the bottom without bouncing off the rubber stoppers.',
      'Drive evenly through your full foot to stand back up, stopping just short of harshly locking your knees.',
      'When finished, rotate the side safety handles inward and confirm the sled is hooked before stepping off.',
    ],
    breathingCue: 'Inhale as you lower down; exhale firmly as you drive back up.',
    noviceTip: 'Always double-check both safety latches are securely engaged before relaxing your legs at the end of a set.',
    commonMistakes: [
      'Heels lifting off the platform because feet are placed too low.',
      'Lower back peeling off the pad at the bottom of the squat.',
      'Snapping knees aggressively into hard lock-out at the top.',
    ],
  },
  'leg-ext': {
    datasetRefId: '0585',
    targetMuscle: 'Quadriceps',
    secondaryMuscles: ['Hip Flexors'],
    overview:
      'A seated isolation machine that strengthens the front of your thighs and supports knee stability.',
    machineSetup: [
      'Adjust the backrest forward or back so the backs of your knees sit flush against the front edge of the seat and line up with the machine’s pivot dot.',
      'Adjust the lower shin roller pad so it rests cleanly against the front of your lower shin (just above your shoelaces — never on your toes).',
      'Choose a light pin weight and hold the side seat handles lightly to keep your hips planted.',
    ],
    howToSteps: [
      'Sit upright with your lower back against the pad and toes pulled gently upward.',
      'Extend both legs smoothly until they are straight in front of you.',
      'Hold a clean 1-second squeeze in the front of your thighs at the top.',
      'Lower the shin pad slowly over 2–3 seconds without letting the weight plates bang together.',
    ],
    breathingCue: 'Exhale as you straighten your legs; inhale smoothly as you lower the pad.',
    noviceTip: 'Lining your knee joint up with the machine’s pivot axis makes this exercise feel smooth and completely comfortable on the knees.',
    commonMistakes: [
      'Kicking the weight up fast using momentum.',
      'Sitting too far forward so the roller presses on the feet instead of the lower shins.',
      'Lifting hips off the seat during heavy reps.',
    ],
  },
  'leg-curl': {
    datasetRefId: '0586',
    targetMuscle: 'Hamstrings',
    secondaryMuscles: ['Calves', 'Glutes'],
    overview:
      'A focused back-of-the-thigh exercise that strengthens hamstrings and protects knees during running and lifting.',
    machineSetup: [
      'On a lying leg curl machine, line your knee joints up just off the edge of the bench in line with the pivot axis, and set the roller pad just above your heels.',
      'If using a low cable with an ankle cuff, secure the cuff snugly around one ankle and lie face-down on a flat bench.',
      'Pick a light pin weight so your hips can stay pressed flat on the pad throughout every rep.',
    ],
    howToSteps: [
      'Hold the bench handles lightly and press your hips gently into the pad.',
      'Curl your heel smoothly up toward your glutes while keeping your thighs anchored.',
      'Pause briefly at the top squeeze without letting your hips lift off the bench.',
      'Lower your leg slowly all the way back to a controlled stretch.',
    ],
    breathingCue: 'Exhale as you curl your heel up; inhale steadily as you lower it down.',
    noviceTip: 'Pressing your hips gently into the bench stops your lower back from arching and makes your hamstrings work much better.',
    commonMistakes: [
      'Lifting your hips up off the bench as the heel rises.',
      'Using momentum to swing the pad upward.',
      'Letting the leg drop quickly on the return.',
    ],
  },
  'glute-kickback': {
    targetMuscle: 'Glutes',
    secondaryMuscles: ['Hamstrings', 'Core'],
    overview:
      'A cable machine isolation exercise that targets the glutes cleanly one leg at a time.',
    machineSetup: [
      'Move the cable pulley to the lowest notch and attach a padded ankle strap.',
      'Wrap the strap snugly around one ankle, select a light pin weight, and face the cable tower.',
      'Hold the frame lightly with both hands, take a slight forward hinge at the hips, and keep a soft bend in your standing leg.',
    ],
    howToSteps: [
      'Brace your stomach gently so your lower back stays completely still.',
      'Drive your working heel straight back and slightly upward in a smooth arc.',
      'Pause for 1 full second at the back to squeeze your glute firmly.',
      'Bring your foot slowly back beside your standing foot without swinging.',
    ],
    breathingCue: 'Exhale as you push your heel back; inhale slowly as your leg returns.',
    noviceTip: 'Stop kicking back the moment your lower back starts to arch — a shorter, controlled range targets the glute far better.',
    commonMistakes: [
      'Arching the lower back excessively to swing the leg higher.',
      'Turning the hips sideways instead of keeping them square to the machine.',
      'Using heavy weight that pulls your upper body around.',
    ],
  },
  'calf-extension': {
    datasetRefId: '0594',
    targetMuscle: 'Calves (Gastrocnemius & Soleus)',
    secondaryMuscles: ['Ankle Stabilisers'],
    overview:
      'A guided calf machine movement that builds lower-leg strength and ankle resilience.',
    machineSetup: [
      'Adjust the seat position so your knees stay almost straight (with a tiny soft bend) when the balls of your feet rest on the lower edge of the footplate.',
      'Select a light-to-moderate weight on the stack and hold the side handles.',
    ],
    howToSteps: [
      'Let your heels drift back gently until you feel a clear, comfortable stretch in your calves, pausing for 1 second.',
      'Press smoothly through the balls of your feet (especially behind the big toe) until ankles are fully extended.',
      'Pause at peak contraction for 1 second before lowering slowly back into the stretch.',
    ],
    breathingCue: 'Exhale as you press through the balls of your feet; inhale during the slow return.',
    noviceTip: 'A 1-second pause at the bottom stretch stops your Achilles tendon from doing a bouncy spring and makes your calves actually grow.',
    commonMistakes: [
      'Bouncing up and down quickly with short half-reps.',
      'Rolling outward onto the little toes instead of pressing evenly across the ball of the foot.',
      'Bending the knees back and forth to move the pad.',
    ],
  },
  'calf-raise': {
    datasetRefId: '1372',
    targetMuscle: 'Calves',
    secondaryMuscles: ['Ankle Stabilisers'],
    overview:
      'A bent-knee calf raise that specifically strengthens the deeper soleus calf muscle used in walking and running.',
    machineSetup: [
      'On a seated calf machine, set the knee pad snugly over your lower thighs and unhook the safety lever once lifted.',
      'Or stand on a sturdy step/weight plate holding a wall or rail with a slight, steady bend in your knees.',
    ],
    howToSteps: [
      'Place the balls of your feet firmly on the platform with heels free to drop below the edge.',
      'Lower your heels slowly into a full stretch and pause for 1 full second.',
      'Drive smoothly upward as high as possible onto the balls of your feet while keeping the same knee bend.',
      'Pause briefly at the top, then lower slowly under control.',
    ],
    breathingCue: 'Exhale as you press upward; inhale steadily as your heels lower.',
    noviceTip: 'Slow, deliberate reps with a pause at the bottom feel much harder — start lighter than you expect.',
    commonMistakes: [
      'Bouncing rapidly through the bottom stretch.',
      'Straightening and bending your knees during the set.',
      'Rushing the lowering phase.',
    ],
  },
  'kb-swing': {
    datasetRefId: '0549',
    targetMuscle: 'Glutes & Hamstrings',
    secondaryMuscles: ['Core', 'Upper Back', 'Cardio Engine'],
    overview:
      'A rhythmic hip-hinge power exercise that strengthens the back of your body and raises your heart rate quickly.',
    machineSetup: [
      'Place a light-to-moderate kettlebell (often 8–12 kg to learn) about one foot in front of your toes on a clear floor space.',
      'Stand slightly wider than shoulder width with toes turned out slightly.',
    ],
    howToSteps: [
      'Hinge back at the hips with a flat back, grab the handle with both hands, and hike the bell back between your upper thighs like a rugby pass.',
      'Snap your hips forward crisply to stand tall, squeezing your glutes and abs so the bell floats naturally to chest height.',
      'Keep your arms relaxed like ropes — do not lift the bell with your shoulders.',
      'Wait until your forearms nearly touch your hips before hinging back for the next swing.',
    ],
    breathingCue: 'Sharp exhale through pursed lips as your hips snap forward; inhale on the backswing.',
    noviceTip: 'If your lower back feels tired, check you are hinging at the hips (not squatting) and standing straight rather than leaning back.',
    commonMistakes: [
      'Squatting up and down instead of hinging through the hips.',
      'Lifting the kettlebell overhead with your arms instead of driving from your hips.',
      'Leaning far backward at the top of the swing.',
    ],
  },
  'box-jump': {
    targetMuscle: 'Explosive Legs & Glutes',
    secondaryMuscles: ['Calves', 'Core'],
    overview:
      'A power and agility movement that builds springy legs and controlled landings.',
    machineSetup: [
      'Choose a soft foam plyo box set to its lowest stable height (e.g. 50 cm / 20 in) with clear floor space around it.',
      'Stand about one foot length away from the box edge with feet hip-width apart.',
    ],
    howToSteps: [
      'Swing your arms back slightly as you dip into a quick quarter-squat.',
      'Drive your arms upward and jump smoothly onto the centre of the box.',
      'Land softly and quietly with knees bent slightly and weight balanced over your mid-foot.',
      'Stand all the way tall on top of the box, then step down one foot at a time (do not rebound-jump down).',
    ],
    breathingCue: 'Exhale crisply as you jump; reset your breath after stepping down.',
    noviceTip: 'Always step down instead of jumping backward off the box — it protects your calves and Achilles tendons.',
    commonMistakes: [
      'Choosing a box that is too tall and landing in a deep collapsed squat.',
      'Jumping backward off the box between reps.',
      'Landing stiff-legged with loud, heavy foot slaps.',
    ],
  },
  'cycling-sprint': {
    targetMuscle: 'Cardio & Quadriceps',
    secondaryMuscles: ['Hamstrings', 'Calves'],
    overview:
      'Short, low-impact bike intervals that boost stamina and heart fitness without pounding your joints.',
    machineSetup: [
      'Adjust the saddle height so it lines up roughly with your hip bone when standing beside the bike (leaving a slight knee bend at the bottom of the pedal stroke).',
      'Adjust handlebar height for a comfortable upright reach and tighten foot straps snugly if fitted.',
      'Warm up with 2–3 minutes of easy spinning before your first sprint.',
    ],
    howToSteps: [
      'Turn resistance up to a firm level so the pedals feel smooth — not spinning uncontrollably fast.',
      'Drive hard through the pedals for 20 seconds while keeping your upper body steady and shoulders relaxed.',
      'Drop resistance back down and spin easily for your 40-second recovery window.',
      'Repeat evenly so your last sprint feels almost as strong as your first.',
    ],
    breathingCue: 'Keep rhythmic, deep breaths during the sprint and slow nasal-in/mouth-out breaths during recovery.',
    noviceTip: 'If your knees ache at the front, raise the saddle by one notch; if your hips rock side to side, lower it by one notch.',
    commonMistakes: [
      'Setting the saddle too low, which overloads the knees.',
      'Using zero resistance so legs bounce wildly out of control.',
      'Gripping the handlebars so tightly that shoulders and neck stiffen up.',
    ],
  },
  'plank': {
    datasetRefId: '0464',
    targetMuscle: 'Deep Core & Abs',
    secondaryMuscles: ['Shoulders', 'Glutes'],
    overview:
      'A joint-friendly core brace that teaches you how to protect your spine during squats, rows, and everyday lifting.',
    machineSetup: [
      'Roll out an exercise mat on a flat surface.',
      'Place forearms on the mat with elbows stacked directly underneath your shoulders.',
    ],
    howToSteps: [
      'Step your feet back into a straight line from your head to your heels.',
      'Gently tuck your tailbone slightly under, squeeze your glutes, and brace your stomach as if preparing for a light cough.',
      'Push your forearms gently into the mat so your upper back stays broad and strong.',
      'Hold steady with calm, controlled breaths for the target time — stop early if your lower back starts to sag.',
    ],
    breathingCue: 'Breathe steadily in through your nose and out through pursed lips — never hold your breath.',
    noviceTip: 'A crisp, tight 30-second plank beats a sagging 2-minute plank every time.',
    commonMistakes: [
      'Letting the hips drop toward the floor and feeling strain in the lower back.',
      'Piking the hips way up into a triangle shape.',
      'Holding your breath until your face turns red.',
    ],
  },
  'ankle-mobility': {
    targetMuscle: 'Ankles & Calves',
    secondaryMuscles: ['Lower Shins'],
    overview:
      'A simple wall warm-up drill that unlocks ankle flexibility so squats, lunges, and walks feel smoother.',
    machineSetup: [
      'Stand facing a clear wall in bare feet or flat trainers.',
      'Place your front toes roughly one fist-width away from the wall in a half-kneeling or split stance.',
    ],
    howToSteps: [
      'Keep your front heel glued completely flat on the floor.',
      'Slowly glide your front knee forward over your middle toes until it gently touches the wall.',
      'Pause for 2 seconds while feeling a smooth stretch in the back of the lower calf/ankle.',
      'Glide back cleanly and repeat for all reps, then switch sides.',
    ],
    breathingCue: 'Exhale gently as your knee glides forward toward the wall.',
    noviceTip: 'If your heel lifts before your knee reaches the wall, slide your toes 1–2 cm closer to the wall and build distance gradually.',
    commonMistakes: [
      'Letting the front heel peel up off the floor.',
      'Letting the knee cave inward instead of tracking over the middle toes.',
      'Bouncing aggressively into the wall.',
    ],
  },
  'va-3': {
    datasetRefId: '1760',
    targetMuscle: 'Quadriceps & Glutes',
    secondaryMuscles: ['Core', 'Upper Back'],
    overview:
      'The single best beginner squat — holding the weight in front naturally keeps your torso upright and helps you squat deeper.',
    machineSetup: [
      'Hold a kettlebell by its horns (or a dumbbell vertically by its top head) snugly against your upper chest.',
      'Stand slightly wider than shoulder width with toes turned slightly outward.',
    ],
    howToSteps: [
      'Keep elbows tucked softly downward and chest proud.',
      'Lower slowly for 4 seconds, sitting smoothly between your knees while keeping heels flat.',
      'Pause for 1 full second at the bottom without relaxing your core.',
      'Stand tall over 2 seconds by driving evenly through your whole foot.',
    ],
    breathingCue: 'Inhale as you lower for 4 seconds; exhale smoothly as you drive back up.',
    noviceTip: 'If your heels want to lift, stand with your heels resting on two small 1.25 kg or 2.5 kg plates.',
    commonMistakes: [
      'Holding the weight far out away from your chest so your arms tire early.',
      'Rushing the lowering tempo instead of counting steadily.',
      'Letting knees collapse inward on the way up.',
    ],
  },
  'va-4': {
    datasetRefId: '0811',
    targetMuscle: 'Glutes, Quads & Back',
    secondaryMuscles: ['Hamstrings', 'Core', 'Forearms'],
    overview:
      'A beginner-friendly deadlift using a hexagonal bar — standing inside the frame keeps the load centred and is gentler on the lower back.',
    machineSetup: [
      'Load equal plates on both sides of the trap bar (high handles facing up for beginners) and clip collars on.',
      'Step inside the middle of the frame with feet hip-width apart.',
    ],
    howToSteps: [
      'Hinge hips back and bend knees to grip the centre of both side handles evenly.',
      'Flatten your back, lift your chest slightly, and pull gentle tension into the handles.',
      'Push the floor straight down with your legs to stand tall without leaning backward.',
      'Lower the bar smoothly back to the floor under full control and pause briefly before the next rep.',
    ],
    breathingCue: 'Inhale and brace at the bottom; exhale as you finish standing tall.',
    noviceTip: 'Use the raised handles first — they reduce the reach to the floor and make keeping a flat back much easier.',
    commonMistakes: [
      'Gripping too far forward or backward on the handles so the bar tilts.',
      'Rounding the lower back off the ground.',
      'Bouncing the plates rapidly off the floor between reps.',
    ],
  },
};

/**
 * Equipment-aware setup advice so even custom or unmapped exercises give novices
 * clear real-world instructions on how to set up machines, cables, benches, or bars.
 */
export function buildDefaultEquipmentSetup(equipment: string, motionType: string): string[] {
  const eq = equipment.toLowerCase();
  if (eq.includes('machine') || eq.includes('sled') || eq.includes('pec deck')) {
    return [
      'Adjust seat and pad pins first so your working joint lines up smoothly with the machine’s pivot dot or handle path.',
      'Start with a light pin weight (or light plates) for 2–3 practice reps to check the movement feels smooth.',
      'Keep your back or hips planted firmly against the support pad and avoid letting the weight stack bang between reps.',
    ];
  }
  if (eq.includes('cable')) {
    return [
      'Set the pulley height first and clip the handle or rope securely before stepping back.',
      'Select a light starting weight on the stack and take a steady stance so the cable does not pull you off balance.',
      'Keep steady tension on the cable throughout the set without letting the plates slam.',
    ];
  }
  if (eq.includes('barbell') || eq.includes('ez-bar') || eq.includes('trap bar')) {
    return [
      'Check rack hook height and safety bars before adding plates, and always lock collars on both sides.',
      'Start with an empty bar or light warm-up set to groove your grip width and stance.',
      'Keep the bar path balanced and return it cleanly to the rack or floor with control.',
    ];
  }
  if (eq.includes('dumbbell') || eq.includes('kettlebell')) {
    return [
      'Pick a light-to-moderate weight you can move smoothly for all reps with zero swinging.',
      'Clear floor space around your feet (and check bench angle locks firmly if using a bench).',
      'Brace your core first, move through a full controlled range, and set weights down gently when finished.',
    ];
  }
  if (motionType === 'mobility') {
    return [
      'Find a clear patch of mat or wall space where you can move comfortably without rushing.',
      'Ease gently into the stretch — aim for mild tension, never sharp joint pain.',
    ];
  }
  return [
    'Clear a small space around you and set a steady, balanced stance before starting.',
    'Move slowly for the first 2–3 reps to check alignment and breathing before picking up pace.',
  ];
}
