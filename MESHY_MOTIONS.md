# Meshy motions on the girl (3 Dec 2026)

120 moves from the Meshy AI animation library (no dances), rigged on her shape at Meshy and baked onto her own 65 bones.
Her face, mouth and lip sync are not touched. The old Mixamo clips (mixamo_motions/, 190 clips) and the Mixamo loops in moves.json were removed.

Main loops in moves.json: idle = Idle 12, walking = Walking 2 (Meshy 566), running = Run Fast 3 (Meshy 530, a jog), waving = Wave One Hand, talking = Stand and Chat.
Walk and run changed on 4 Dec 2026 (tools/meshy_motions/new_walk_run.py). Old loops were Walking Woman and Meshy Running (a sprint). Walking Woman is no longer used.

"Self" = yes means she may play it by herself while standing idle. Every move can be played on request: `AIWorld.playMotion('Shrug')`. Full list in the app: `AIWorld.motions().names`.

| # | Name | Kind | Seconds | Self | Meshy id |
|---|---|---|---|---|---|
| 1 | Idle | idle | 4.033 | yes | 0 |
| 2 | Idle 1 | idle | 1.9 | yes | 11 |
| 3 | Idle 2 | idle | 4.3 | no | 12 |
| 4 | Idle 3 | idle | 10.0 | yes | 243 |
| 5 | Idle 4 | idle | 14.0 | yes | 244 |
| 6 | Idle 5 | idle | 1.867 | no | 245 |
| 7 | Idle 6 | idle | 7.4 | yes | 246 |
| 8 | Idle 7 | idle | 8.767 | yes | 247 |
| 9 | Idle 8 | idle | 8.033 | yes | 248 |
| 10 | Idle 9 | idle | 2.033 | yes | 249 |
| 11 | Idle 10 | idle | 3.7 | yes | 250 |
| 12 | Idle 11 | idle | 1.9 | yes | 251 |
| 13 | Idle 12 | idle | 6.033 | yes | 252 |
| 14 | Idle 13 | idle | 11.4 | yes | 253 |
| 15 | Idle 14 | idle | 7.533 | no | 254 |
| 16 | Idle 15 | idle | 7.033 | yes | 599 |
| 17 | Confused Scratch | idle | 11.533 | yes | 36 |
| 18 | Mirror Viewing | idle | 7.367 | no | 48 |
| 19 | Chair Sit Idle Female | sit | 11.367 | no | 32 |
| 20 | Long Breathe and Look Around | look | 11.3 | yes | 336 |
| 21 | Short Breathe and Look Around | look | 7.867 | yes | 338 |
| 22 | Look Around Dumbfounded | look | 6.367 | yes | 333 |
| 23 | Alert | look | 4.033 | yes | 2 |
| 24 | Agree Gesture | gesture | 13.033 | yes | 25 |
| 25 | Angry Stomp | gesture | 8.033 | no | 26 |
| 26 | Big Wave Hello | gesture | 5.367 | yes | 28 |
| 27 | Checkout Gesture | gesture | 6.5 | yes | 34 |
| 28 | Formal Bow | gesture | 7.7 | no | 41 |
| 29 | Listening Gesture | talk | 9.367 | yes | 47 |
| 30 | Motivational Cheer | gesture | 9.033 | yes | 49 |
| 31 | Phone Call Gesture | talk | 10.067 | no | 50 |
| 32 | Stand and Chat | talk | 5.2 | yes | 56 |
| 33 | Wave One Hand | gesture | 4.133 | yes | 290 |
| 34 | Cheer with Both Hands Up | gesture | 1.9 | yes | 298 |
| 35 | Cheer with Both Hands | gesture | 2.967 | yes | 303 |
| 36 | Cheer with One Hand Up | gesture | 1.7 | yes | 306 |
| 37 | Talk Passionately | talk | 10.3 | yes | 308 |
| 38 | Talk with Left Hand on Hip | talk | 5.2 | yes | 309 |
| 39 | Talk with Left Hand Raised | talk | 4.667 | yes | 310 |
| 40 | Stand Talking Angry | talk | 20.833 | yes | 311 |
| 41 | Phone Conversation | talk | 4.867 | no | 312 |
| 42 | Talk with Hands Open | talk | 4.0 | yes | 313 |
| 43 | Talk with Right Hand Open | talk | 3.767 | yes | 314 |
| 44 | Hand on Hip Gesture | gesture | 5.033 | yes | 315 |
| 45 | Headache Relief | gesture | 4.867 | no | 316 |
| 46 | Shrug | gesture | 2.033 | yes | 317 |
| 47 | Scheming Hand Rub | gesture | 3.333 | yes | 318 |
| 48 | Personalized Gesture | gesture | 2.033 | yes | 297 |
| 49 | Wave for Help | gesture | 5.067 | no | 291 |
| 50 | Sit to Stand Transition Female | sit | 4.733 | no | 52 |
| 51 | Stand to Sit Transition Male | sit | 4.767 | no | 57 |
| 52 | Step to Sit Transition | sit | 5.7 | no | 58 |
| 53 | Walk to Sit | sit | 8.367 | no | 60 |
| 54 | Sitting Answering Questions | sit | 9.7 | no | 307 |
| 55 | Sit Cheer with Left Hand | sit | 2.7 | no | 300 |
| 56 | Seated Fist Pump | sit | 3.3 | no | 304 |
| 57 | Sitting Clap | sit | 3.367 | no | 354 |
| 58 | Sit Finger Wag No | sit | 4.0 | no | 355 |
| 59 | Sit Hands on Head Lean Back | sit | 4.833 | no | 356 |
| 60 | Sit Thumbs Up Right | sit | 3.867 | no | 357 |
| 61 | Sit Shout Hands on Mouth | sit | 2.033 | no | 358 |
| 62 | Sit Cross-legged | sit | 9.567 | no | 362 |
| 63 | Sit Cross-legged on Floor | sit | 2.533 | no | 363 |
| 64 | Sit on Chair Arms Crossed | sit | 2.4 | no | 364 |
| 65 | Sit to Standtransition Female 2 | sit | 2.3 | no | 360 |
| 66 | Stand Clap and Sit Down | sit | 4.2 | no | 299 |
| 67 | Stand Wave and Sit Down | sit | 3.5 | no | 302 |
| 68 | Stand Up 1 | sit | 8.3 | no | 344 |
| 69 | Kneel on One Knee and Stand | sit | 2.567 | no | 365 |
| 70 | Falling Down | sit | 2.3 | no | 366 |
| 71 | Angry to Tantrum Sit | sit | 8.533 | no | 368 |
| 72 | Stand to Side Lying | sit | 9.7 | no | 370 |
| 73 | Sit Lie Bed | sit | 7.667 | no | 371 |
| 74 | Sleep on Desk | sleep | 23.867 | no | 263 |
| 75 | Sleep Normally | sleep | 1.733 | no | 267 |
| 76 | Sit and Doze Off | sleep | 17.333 | no | 268 |
| 77 | Toss and Turn | sleep | 17.667 | no | 270 |
| 78 | Wake Up and Look Up | sleep | 3.533 | no | 271 |
| 79 | Lie on Chair, Sunbathe and Sleep | sleep | 11.533 | no | 272 |
| 80 | Stand and Drink | drink | 8.9 | no | 342 |
| 81 | Sit and Drink | drink | 11.2 | no | 343 |
| 82 | Female Crouch Pick Up Place Side | pickup | 9.567 | no | 274 |
| 83 | Female Bend Over Pick Up Inspect | pickup | 3.867 | no | 281 |
| 84 | Female Stand Pick Fruit Basket | pickup | 6.2 | no | 278 |
| 85 | Collect Object | pickup | 6.033 | no | 284 |
| 86 | Air Squat | workout | 1.9 | no | 319 |
| 87 | Jumping Jacks | workout | 1.133 | no | 326 |
| 88 | Push Up | workout | 1.533 | no | 329 |
| 89 | Situps | workout | 2.3 | no | 330 |
| 90 | Bicep Curl | workout | 5.9 | no | 320 |
| 91 | Big Heart Gesture | acting | 6.2 | yes | 27 |
| 92 | Call Gesture | acting | 7.533 | yes | 29 |
| 93 | Catching Breath | acting | 7.033 | no | 31 |
| 94 | Happy Jump Female | acting | 9.867 | no | 44 |
| 95 | Shouting Angrily | acting | 7.2 | no | 51 |
| 96 | Victory Cheer | acting | 9.367 | yes | 59 |
| 97 | Half Squat with Thumb Up | acting | 3.733 | yes | 387 |
| 98 | Show Both Arm Muscles | acting | 1.9 | yes | 388 |
| 99 | Head Hold in Pain | acting | 3.733 | no | 391 |
| 100 | Victory Fist Pump | acting | 1.533 | yes | 403 |
| 101 | Jazz Hands | acting | 2.767 | no | 408 |
| 102 | Finger Wag No | acting | 5.033 | yes | 409 |
| 103 | Kick a Soccer Ball | acting | 1.667 | no | 410 |
| 104 | Victory | acting | 8.567 | yes | 412 |
| 105 | Happy Sway Standing | acting | 10.033 | yes | 415 |
| 106 | Left Hand Bitten, Step Back | acting | 4.067 | no | 420 |
| 107 | Jump with Arms Open | jump | 3.7 | no | 460 |
| 108 | Regular Jump | jump | 1.9 | no | 466 |
| 109 | Walking Woman | walk | 1.0 | no | 1 |
| 110 | Casual Walk | walk | 4.2 | no | 30 |
| 111 | Confident Strut | walk | 2.7 | no | 107 |
| 112 | Thoughtful Walk | walk | 4.733 | no | 121 |
| 113 | Texting Walk | walk | 2.033 | no | 122 |
| 114 | Sneaky Walk | walk | 2.867 | no | 559 |
| 115 | Walk Backward | walk | 0.9 | no | 544 |
| 116 | Step Back | walk | 0.9 | no | 543 |
| 117 | Idle Turn Left | turn | 0.967 | no | 576 |
| 118 | Idle Turn Right | turn | 1.133 | no | 586 |
| 119 | Walk Turn Right (female) | turn | 3.7 | no | 584 |
| 120 | Slap Reaction | reaction | 4.867 | no | 173 |

Rebuild: tools/meshy_motions (proxy.mjs makes the light copy, meshy_bake.py converts one clip, build_lib.py all 120, build_moves.py the 5 loops, stick.py draws check pictures).

STANDUP_V1 (3 Dec, Imran: "standing looks drunk, crouched"): Meshy's standing moves had knees bent about 28 deg, hips about 5 cm low and swaying up to 7 cm. tools/meshy_motions/standup.py now keeps only 35 % of the leg bend, half the hip sway, and puts her lowest foot on the floor every frame. Done on the idle, talking and waving loops and on 56 standing moves (idle, look, talk, gesture, acting). Not on sitting, lying, workout, jumps, walks, turns, squats. Main idle changed from Idle 3 to Idle 12 (calmest one).

POSTURE_V1 (3 Dec, Imran: "posture has to be 90 degrees, walk a little like 95 degrees, check all motions"): every move was measured on her real skeleton (back lean = hips to neck, forward/back and side). Many standing moves leaned back 5-11 deg (looks drunk), some forward 7-14 deg, the walk leaned back 4 deg. tools/meshy_motions/posture.py turns the whole upper body around the hips by one fixed amount per move so the average back is straight up (0 deg = 90) for standing moves and 5 deg forward (95) for walks; side lean set to 0. The motion inside each move (nods, gestures) is kept. 72 moves + idle/talking/waving/walking loops done, all within 0.5 deg. Left as made (meant to bend): Formal Bow, Catching Breath, Half Squat with Thumb Up, Left Hand Bitten, Kick a Soccer Ball, Happy Jump Female, Sneaky Walk, and all sitting, lying, sleeping, workout, pick-up, drink, jump moves. Running keeps its own 9 deg forward lean.
