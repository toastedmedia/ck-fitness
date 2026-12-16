/* Every admin page, described once. Each of the five designs draws the same pages its own way.
   A cell written "ok|Paid" becomes a status label (ok, warn, bad, info, mute, gold). */
const PLACES = [
 ["today","Today","What needs you now"],["people","People","Members, leads, calls and bookings"],["coach","Ask Coach","What members ask the AI coach"],
 ["content","Content","Trainings, videos, meal plans"],["messages","Messages","WhatsApp, email, push and texts"],["money","Money","Payments and growth"],["settings","Settings","Switches, checks and tools"]];
const ICON = {
 today:"M4 13h6V4H4zM14 20h6V11h-6zM14 4h6v4h-6zM4 20h6v-4H4z",
 people:"M9 4a3 3 0 100 6 3 3 0 000-6zM3 20c.5-3.5 3-5 6-5s5.5 1.5 6 5M17 6a2.4 2.4 0 110 4.8M16 14.2c2.6 0 4.5 1.3 5 4.3",
 coach:"M4 5h16v11H9l-5 4zM8 9h8M8 12h5",content:"M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5",
 messages:"M3 6h18v12H3zM3 7l9 7 9-7",money:"M3 7h18v10H3zM3 11h18M7 15h3",
 settings:"M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4M4 12h16",
 help:"M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.9.7-1.5 1.1-1.5 2.2M12 17h.01",
 search:"M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4",spark:"M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z",back:"M15 5l-7 7 7 7",menu:"M4 7h16M4 12h16M4 17h16",close:"M6 6l12 12M18 6L6 18",
 play:"M8 5l11 7-11 7z"};
const OPS="oa",PPL="oac",ALL="oacsm";
/* [page, menu label, roles: o owner a admin c coach s support m content] */
const MENU = {
 today:[["today","Today",ALL]],
 people:[["members","Members","oasc"],["leads","Leads",PPL],["calendar","Calendar",PPL],["calls","Call list",PPL],["support","Support inbox","oasc"],["community","Community","oasc"]],
 coach:[["coach-questions","Ask Coach",PPL]],
 content:[["trainings","Trainings","oamc"],["videos","Videos","oam"],["meal-plans","Meal plans","oacm"],["banners","Home banners","oam"],["tags","Training tags","oam"]],
 messages:[["whatsapp","WhatsApp",PPL],["email","Email",OPS],["push","Push notifications",OPS],["auto-push","Automatic pushes",OPS],["texts","Text messages",OPS]],
 money:[["payments","Payments",OPS],["kpis","KPIs",OPS]],
 settings:[["settings","Settings",OPS],["assistant","Assistant",OPS],["calorie-test","Calorie test",OPS],["android","Android test app",ALL],["crm","CRM sync",OPS],["health","Site health",OPS],["audit","Audit log",OPS]]};
const TABS = {
 member:[["member","Overview"],["member-questionnaire","Questionnaire"],["member-checkins","Check-ins"],["member-progress","Progress"],["member-trainings","Trainings"],["member-activity","Activity"],["member-photos","Photos"],["member-nutrition","Nutrition"],["member-notes","Notes"]],
 leads:[["leads","Board"],["leads-list","List"]],
 calendar:[["calendar","Bookings"],["calendar-block","Block time"],["calendar-hours","Hours and settings"]],
 coach:[["coach-questions","Questions"],["coach-learning","Coach learning"],["coach-chats","Chats"],["coach-settings","Settings"]],
 training:[["training-outline","Outline"],["training-details","Details"],["training-settings","Instructor and settings"],["training-progress","Member progress"],["training-access","Selected members"],["training-emails","Emails"],["training-preview","Preview"]],
 email:[["email","Dashboard"],["email-campaigns","Campaigns"],["email-automations","Automations"],["email-subscribers","Subscribers"],["email-templates","Templates"],["email-reports","Reports"]],
 whatsapp:[["whatsapp","Inbox"],["whatsapp-setup","Connection settings"]],
 assistant:[["assistant","Alerts and drafts"],["learning","Assistant learning"]]};
const PAGES = {};
/* place, menu page it belongs to, title, one line, options, blocks */
const P=(id,place,up,t,sub,o,...blocks)=>PAGES[id]={id,place,up,t,sub,...o,blocks};
const days=["Dec 10","Dec 11","Dec 12","Dec 13","Dec 14","Dec 15","Dec 16"];
const signups=[11,15,19,11,11,1,2], workouts=[4,4,2,3,5,4,4];
const F=(l,t,v,o)=>({l,t,v,...(o||{})});

P("today","today","today","Today","",{how:"daily-routine",ask:["What did I miss since yesterday?","Draft replies to the help requests","Who should I call first?"]});

/* ---------- People ---------- */
P("members","people","members","Members","Everyone with an account. Tap a group, search, or tick people to change many at once.",{how:"find-member",act:[["Add member","add-member",1],["Import CSV","import-members"]],ask:["Message everyone quiet for 7+ days","Who joined this week but has not started?","Tag the new sign-ups as Winter group"]},
 {k:"groups",items:[["Everyone","255"],["CK Members","31"],["Free","224"],["Quiet 7+ days","150"],["Setup not finished","14"],["New this week","70"]]},
 {k:"table",t:"Members",tick:1,search:"Name, email or phone",open:"member",cols:["Name","Plan","Last active","This week","Joined"],rows:[
  ["Simran Gill","ok|CK Member","Today","3 of 3 workouts","Nov 4"],["Priya Dhaliwal","ok|CK Member","Yesterday","2 of 3 workouts","Oct 19"],["Harleen Sandhu","mute|Free","Today","1 of 2 workouts","Dec 12"],
  ["Navi Brar","warn|Payment problem","3 days ago","0 of 3 workouts","Nov 21"],["Ritu Sharma","mute|Free","9 days ago","0 of 2 workouts","Dec 3"],["Amrit Toor","info|Setup not finished","Dec 14","Not started","Dec 14"],["Jasleen Virk","ok|CK Member","11 days ago","0 of 3 workouts","Oct 28"]]});
P("add-member","people","members","Add a member","Creates the account. The person sets their own password.",{how:"add-member",back:["members","Members"]},
 {k:"form",w:2,t:"Who is it?",f:[F("First name","text","Simran"),F("Last name","text","Gill"),F("Email","text","simran@example.com"),F("Phone","text","604-555-0142"),F("What to give","radio","One training only",{o:["Nothing yet","One training only","CK Membership (studio client)"]}),F("Training","select","Start Here",{o:["Start Here","12-Week Transformation","CK Winter Challenge"]}),F("Email a link to set a password","check",1)],b:["Add member"]},
 {k:"note",t:"Already has an account?",x:"If the email is already signed up, the missing details are filled in and nothing is duplicated."});
P("import-members","people","members","Import members","Add many people from a CSV file.",{how:"import-members",back:["members","Members"]},
 {k:"steps",t:"Four steps",items:[["Choose the file","A CSV with an Email column","done"],["Match the columns","Name, email and phone found","now"],["Choose tags and a training","Optional, for everyone in the file",""],["Import and read the report","Keep the page open",""]]},
 {k:"table",t:"First rows of your file",cols:["Name","Email","Phone","Result"],rows:[["Meera Gill","meera@example.com","604-555-0118","ok|New"],["Tania Rai","tania@example.com","778-555-0190","info|Exists, fills blanks"],["Deep Sohal","No email","604-555-0127","bad|Skipped"]]},
 {k:"form",t:"For everyone in the file",f:[F("Tags","text","Winter group"),F("Training","select","None",{o:["None","Start Here","CK Winter Challenge"]}),F("Email each person a link to set a password","check",0)],b:["Import 2 people"]});
const mem={back:["members","Members"],tabs:"member",hero:["Simran Gill","CK Member since November 4","simran@example.com","604-555-0142"],ask:["Write Simran a message about this week","What has Simran struggled with?","Add a note: wants to train three days"]};
P("member","people","members","Simran Gill","Overview",{...mem,how:"find-member"},
 {k:"rings",t:"This week",items:[["Workouts","3 of 3",100],["Daily check-ins","5 of 7",71],["Water","4 of 7 days",57],["Steps goal","6 of 7 days",86]]},
 {k:"form",t:"Send a message",f:[F("Arrives in the app and on the phone","area","Three out of three this week, Simran. How did the hip thrusts feel?")],b:["Send message"]},
 {k:"facts",t:"Account",items:[["Plan","ok|CK Member, complimentary"],["Email","ok|Confirmed"],["Phone app","iPhone, notifications on"],["Friends invited","2, one joined"],["Tags","Studio client, Winter group"],["Staff role","None"]],b:["Edit details"]},
 {k:"form",t:"Change the plan by hand",f:[F("Plan","select","Member",{o:["None","Member","Premium"]}),F("Type","radio","Complimentary",{o:["Complimentary","Paid in cash or e-transfer"]})],b:["Save plan"]});
P("member-questionnaire","people","members","Simran Gill","Answers from sign-up",{...mem,how:"find-member"},
 {k:"note",t:"Health and safety",x:"Lower back tightness. Not pregnant or postpartum. Agreed that the app is not medical advice.",tone:"warn"},
 {k:"facts",t:"Goals",items:[["Main goal","Get stronger"],["Days a week","3"],["Place","Gym"],["Experience","Beginner"]],b:["Edit answers"]},
 {k:"facts",t:"Body and food",items:[["Height","163 cm"],["Starting weight","71 kg"],["Food","Vegetarian"],["Units","kg and cm"]]});
P("member-checkins","people","members","Simran Gill","How the weeks felt",{...mem,how:"find-member"},
 {k:"line",t:"Energy and sleep, out of 5",x:["Nov 9","Nov 16","Nov 23","Nov 30","Dec 7","Dec 14"],s:[["Energy",[2,3,3,4,4,5]],["Sleep",[3,3,2,3,4,4]]],w:2},
 {k:"table",t:"Weekly check-ins",cols:["Week","Workouts","Energy","What Simran wrote"],rows:[["Dec 14","3 of 3","5","Feeling strong, slept better"],["Dec 7","2 of 3","4","Busy at work, missed Friday"],["Nov 30","3 of 3","4","Back felt fine"]]});
P("member-progress","people","members","Simran Gill","Weight, measurements and habits",{...mem,how:"find-member"},
 {k:"line",t:"Weight in kg",x:["Nov 4","Nov 11","Nov 18","Nov 25","Dec 2","Dec 9","Dec 16"],s:[["Weight",[71,70.6,70.2,70.1,69.4,69,68.7]]],w:2,min:67},
 {k:"table",t:"Measurements",cols:["","Nov 4","Dec 2","Change"],rows:[["Waist","84 cm","81 cm","ok|-3 cm"],["Hips","104 cm","102 cm","ok|-2 cm"],["Thigh","61 cm","60 cm","ok|-1 cm"]]},
 {k:"bars",t:"Last 14 days",items:[["Water goal met",9,14],["Steps goal met",11,14],["Weighed in",4,14]]});
P("member-trainings","people","members","Simran Gill","What is open and how far along",{...mem,how:"give-access"},
 {k:"table",t:"Has access",cols:["Training","Why","Progress",""],rows:[["12-Week Transformation","Included in the plan","22 of 84 lessons","btn|Remove"],["CK Winter Challenge","Given by Chanveer","6 of 30 lessons","btn|Remove"],["Start Here","Free training","ok|Completed",""]]},
 {k:"table",t:"Locked",cols:["Training","Why",""],rows:[["5 Days Core & Pelvic Foundation","Selected members only","btn|Give this training"]]},
 {k:"form",t:"Give access",f:[F("Training","select","5 Days Core & Pelvic Foundation",{o:["5 Days Core & Pelvic Foundation","24-Week Transformation"]}),F("What to give","radio","This training only",{o:["This training only","CK Membership (all member trainings)"]})],b:["Give access"]});
P("member-activity","people","members","Simran Gill","Everything, newest first",{...mem,how:"find-member"},
 {k:"timeline",t:"Activity",items:[["Today, 7:42 AM","Finished Day 3, Lower Body + Core"],["Today, 7:05 AM","Opened a push: today's session is ready"],["Yesterday","Added 1,500 mL water and 8,214 steps"],["Dec 14","Sent the weekly check-in"],["Dec 13","Kv gave CK Winter Challenge"]]});
P("member-photos","people","members","Simran Gill","Progress photos, private to the CK team",{...mem,how:"rules"},
 {k:"photos",t:"First and latest, front",items:["Nov 4","Dec 14"]},
 {k:"photos",t:"Every week",items:["Nov 4","Nov 11","Nov 18","Nov 25","Dec 2","Dec 14"]});
P("member-nutrition","people","members","Simran Gill","Meals against the daily targets",{...mem,how:"find-member"},
 {k:"bars",t:"Today",items:[["Calories",1240,1750],["Protein (g)",68,105],["Carbs (g)",138,190],["Fat (g)",41,58]]},
 {k:"table",t:"Latest meals",w:2,cols:["Meal","When","Calories","Protein"],rows:[["Moong dal, 2 roti, salad","Today, 1:10 PM","520","24 g"],["Greek yogurt and berries","Today, 8:20 AM","240","20 g"],["Paneer bhurji, 1 roti","Yesterday","480","27 g"]]},
 {k:"form",t:"AI scans a day",f:[F("Limit","select","5 (standard)",{o:["5 (standard)","10","Unlimited"]})],b:["Save limit"]});
P("member-notes","people","members","Simran Gill","Private notes, for staff only",{...mem,how:"rules"},
 {k:"form",t:"Add a note",f:[F("Note","area","",{h:"The member never sees this."})],b:["Save note"]},
 {k:"timeline",t:"Notes",items:[["Dec 11, Chanveer","Wants to move to three days in January."],["Nov 20, Kv","Prefers WhatsApp after 6 PM."]]});
const leadAct=[["Add contact",null,1],["Import CSV","import-leads"],["Export CSV",null]];
P("leads","people","leads","Leads","Everyone who asked about CK. Drag a card when the stage changes.",{how:"new-lead",tabs:"leads",act:leadAct,ask:["Draft replies to this week's new enquiries","Which follow-ups are due today?","Who went quiet after we replied?"]},
 {k:"board",cols:[["New lead",[["Meera Gill","Instagram","2 hours ago","gold|Reply ready"],["Tania Rai","Website","Yesterday",""]]],["Contacted",[["Deep Sohal","WhatsApp","3 days quiet","warn|Follow up"],["Kiran Johal","Referral","Dec 14",""]]],["Consult booked",[["Manpreet Uppal","Website","Today, 6:00 PM","info|Today"]]],["Consult done",[["Ravina Sekhon","Instagram","Dec 15","gold|Became a client?"]]],["Client",[["Gagan Atwal","Referral","Dec 11","ok|Client"]]],["Lost",[]]]});
P("leads-list","people","leads","Leads","Everyone who asked about CK.",{how:"new-lead",tabs:"leads",act:leadAct},
 {k:"table",t:"Leads",tick:1,search:"Name, phone or email",open:"lead",cols:["Name","Stage","Source","Can we email?","Next step"],rows:[["Meera Gill","info|New lead","Instagram","ok|Yes","Reply today"],["Deep Sohal","warn|Contacted","WhatsApp","mute|Not sure","Follow up Dec 17"],["Manpreet Uppal","gold|Consult booked","Website","ok|Yes","Today, 6:00 PM"],["Ravina Sekhon","ok|Consult done","Instagram","ok|Yes","Became a client?"]]});
P("lead","people","leads","Ravina Sekhon","Consult done on December 15. Came from Instagram.",{how:"became-client",back:["leads","Leads"],act:[["Became a client",null,1],["Call",null],["WhatsApp","whatsapp"]],ask:["Write a thank-you to Ravina","Book another call on Friday","What did we talk about?"]},
 {k:"form",t:"Became a client",tone:"ok",f:[F("CK Membership","radio","Complimentary",{o:["Complimentary","Paid in cash or e-transfer","No membership"]}),F("Training","select","12-Week Transformation",{o:["None","12-Week Transformation","CK Winter Challenge"]}),F("Email a welcome now","check",1)],b:["Make a client"]},
 {k:"timeline",t:"Timeline",items:[["Dec 15, 6:20 PM","Consultation done. Wants to start in January, two evenings a week."],["Dec 13","Booked a consultation on the website"],["Dec 12","Chanveer replied by email"],["Dec 12","New lead from Instagram"]]},
 {k:"form",t:"Add a note or follow-up",f:[F("Type","select","Call",{o:["Note","Call","WhatsApp","Email","Met in person"]}),F("What happened","area",""),F("Follow up on","date","2026-12-18")],b:["Save"]});
P("import-leads","people","leads","Import leads","From a CSV file, for example an export from your old system.",{how:"import-leads",back:["leads","Leads"]},
 {k:"form",w:2,t:"Import",f:[F("File","file","leads-december.csv"),F("Tags for everyone","text","December import"),F("Source","text","Old system"),F("Stage for new people","select","New lead",{o:["New lead","Contacted","Client"]}),F("Did these people agree to get emails?","radio","Not sure: never email them",{o:["Yes, they agreed","They are clients","They sent an enquiry","Not sure: never email them"]}),F("Start matching email series","check",0)],b:["Import leads"]},
 {k:"note",t:"Safe to run twice",x:"People are matched by email, then phone. Blanks are filled in; a stage is never changed."});
P("calendar","people","calendar","Calendar","Free 15-minute consultations.",{how:"consults",tabs:"calendar",act:[["Add a booking",null,1]],ask:["Who am I speaking to today?","Move Manpreet to Friday at 5","Block Friday afternoon"]},
 {k:"bookings",items:[["Today, Wednesday December 16",[["6:00 PM","Manpreet Uppal","Wants to lose weight after the second baby","604-555-0161"],["6:30 PM","Harleen Sandhu","Asking about home workouts","604-555-0107"]]],["Friday December 18",[["12:15 PM","Kiran Johal","Referred by Simran","778-555-0155"]]],["Monday December 21",[["5:45 PM","Meera Gill","New to strength training","604-555-0118"]]]]});
P("calendar-block","people","calendar","Calendar","Tap a time to block it. Tap again to open it.",{how:"block-time",tabs:"calendar"},
 {k:"slots",t:"Friday December 18",b:["Block whole day","Block morning","Block afternoon","Block evening"]});
P("calendar-hours","people","calendar","Calendar","When people can book online.",{how:"hours",tabs:"calendar"},
 {k:"toggles",t:"Online booking",items:[["People can book on the website","chardikalafitness.com/consult",1],["Email the team about every booking","info@chardikalafitness.com",1],["Reminders by email","The day before and one hour before",1]]},
 {k:"table",t:"Weekly hours",cols:["Day","From","To",""],rows:["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"].map(d=>[d,"8:00 AM","8:00 PM","btn|Edit"])},
 {k:"form",t:"Rules",f:[F("Call length","select","15 minutes",{o:["15 minutes","30 minutes"]}),F("Notice","select","2 hours",{o:["2 hours","1 day"]}),F("Days ahead","select","21 days",{o:["14 days","21 days","30 days"]})],b:["Save rules"]},
 {k:"note",t:"Google Calendar",x:"Not connected. Once it is, busy times close by themselves and bookings appear in Google at once.",b:["Connect Google Calendar"]});
P("calls","people","calls","Call list","Who to call today, and why.",{how:"call-list",ask:["Give me the 10 most important calls","Message the ones I can't reach","Why are people missing workouts?"]},
 {k:"groups",items:[["Start with these","10"],["Members quiet 7+ days","18"],["Free accounts quiet","132"],["Reached this week","6"]]},
 {k:"callcards",t:"Call first",items:[["Jasleen Virk","CK Member","11 days quiet, missed 4 workouts","Reason given: no time","604-555-0133"],["Navi Brar","CK Member","3 days quiet, card declined","Last call: no answer, Dec 12","778-555-0171"],["Ritu Sharma","Free","9 days quiet","Reason given: feeling sore","604-555-0188"]]},
 {k:"bars",t:"Why workouts were missed, last 7 days",items:[["No time",21,60],["Low motivation",14,60],["Feeling sore",9,60],["Travelling",5,60]]},
 {k:"table",t:"No meal logged for 2+ days",cols:["Name","Last meal",""],rows:[["Priya Dhaliwal","Dec 13","btn|Message"],["Simran Gill","Dec 14","btn|Message"]]});
P("support","people","support","Support inbox","Questions members send from the app.",{how:"support",ask:["Draft replies to everything waiting","What do people ask most?","Which requests are oldest?"]},
 {k:"groups",items:[["Received","29"],["In progress","4"],["Solved","61"]]},
 {k:"tickets",items:[["Harleen Sandhu","Member access","Sent 3 times, last today","Hi, how do I open the 12-Week training? It shows a lock.","Hi Harleen, thanks for asking. That training is for CK Members. Chanveer can explain how it works on a free 15-minute call. Which day suits you?"],["Priya Dhaliwal","App help","Yesterday","My steps stopped updating since Sunday.","Hi Priya, open Profile, then Apple Health, and tap Update now. If nothing changes, reply here and we will look at it together."],["Ritu Sharma","Coaching","Dec 14","My knees hurt in lunges, what can I do instead?",""]]});
P("community","people","community","Community","Posts, photos and reports.",{how:"community"},
 {k:"note",t:"Community is switched off for members",x:"Posts and settings are kept. Switch it on in Settings, Feature switches, once there are real posts.",b:["Open feature switches"],go:"settings",tone:"warn"},
 {k:"table",t:"Photo posts waiting",cols:["Member","Post","",""],rows:[["Simran Gill","First full push-up","btn|Approve","btn|Reject"]]},
 {k:"table",t:"Reports waiting",cols:["Post by","Reason","Reports",""],rows:[["Unknown member","Selling something","2","btn|Review"]]},
 {k:"form",t:"Post as the CK Team",f:[F("Announcement","area","Winter Challenge starts January 5. Who is in?"),F("Pin to the top","check",1)],b:["Post"]},
 {k:"table",t:"Muted or banned",cols:["Member","Until",""],rows:[["Nobody right now","",""]]},
 {k:"toggles",t:"Community settings",items:[["Photo posts need approval","A staff member approves each one",1],["Open to free accounts","Off means CK Members only",1]]});

/* ---------- Ask Coach ---------- */
const co={tabs:"coach",ask:["What did Coach get wrong this week?","Draft a note about postpartum clients","Summarise what members ask most"]};
P("coach-questions","coach","coach-questions","Ask Coach","What members ask, sorted into topics.",{...co,how:"teach-coach"},
 {k:"groups",items:[["All questions","86"],["Marked unhelpful","4"],["Coach wasn't sure","7"],["Safety","2"]]},
 {k:"bars",t:"Topics",items:[["Exercise form",24,30],["Food and protein",21,30],["Soreness and pain",14,30],["Missed days",11,30],["Using the app",9,30]]},
 {k:"table",t:"Themes that need an answer",w:2,cols:["Question","Times",""],rows:[["Can I train while I have my period?","6","btn|Teach Coach"],["What can I do instead of lunges?","5","btn|Teach Coach"],["How much protein from dal?","4","btn|Teach Coach"]]});
P("coach-learning","coach","coach-questions","Ask Coach","Suggestions from last week's chats. Nothing is learned until you approve it.",{...co,how:"approve-learning"},
 {k:"approve",t:"Waiting for you",items:[["Coaching note","For sore knees, offer a step-up or a supported squat before a lunge.","From 5 chats"],["Coaching note","When someone misses a week, restart with the last finished day, not the first one.","From 3 chats"],["Content idea","A short video about protein in Punjabi food.","From 4 chats"]]},
 {k:"form",t:"Add a coaching note",f:[F("What should Coach know?","area","",{h:"Short and factual, the way you would say it to a member."})],b:["Save note"]},
 {k:"table",t:"Notes Coach follows",cols:["Note","Added","Uses",""],rows:[["How to book the free consultation","Dec 8","12","btn|Edit"],["How Chanveer starts postpartum clients","Dec 6","5","btn|Edit"]]});
P("coach-chats","coach","coach-questions","Ask Coach","Recent chats. Opening one is logged.",{...co,how:"rules"},
 {k:"table",t:"Recent chats",open:"coach-chat",cols:["Member","About","Questions","Rated"],rows:[["Simran Gill","Hip thrust form","4","ok|Helpful"],["Priya Dhaliwal","Protein for vegetarians","3","ok|Helpful"],["Ritu Sharma","Knee pain in lunges","2","bad|Not helpful"]]});
P("coach-chat","coach","coach-questions","Chat with Ritu Sharma","December 14. Marked not helpful.",{how:"teach-coach",back:["coach-chats","Chats"]},
 {k:"chat",w:2,t:"The chat",items:[["m","My knees hurt when I do lunges. What can I do instead?"],["a","Try making the lunge smaller and slower. If the pain stays, stop and talk to a physio."],["m","But what can I do instead today?"]]},
 {k:"form",t:"Teach Coach the answer",f:[F("Next time, say","area","Swap lunges for a supported squat to a bench or a low step-up. Stop if it is sharp pain, and see a physio.")],b:["Save as a coaching note"]},
 {k:"facts",t:"What Coach remembers",items:[["Trains","At home, with dumbbells"],["Watch out for","Right knee"]]});
P("coach-settings","coach","coach-questions","Ask Coach","Who can use it, limits and cost.",{...co,how:"coach-live"},
 {k:"form",t:"Who can use it",f:[F("Ask Coach is live for","radio","Staff only",{o:["Staff only","Staff and the people listed","Every CK Member"]}),F("People listed","area","simran@example.com")],b:["Save"]},
 {k:"form",t:"Daily limit",f:[F("Questions per member a day","select","30",{o:["10","30","50"]})],b:["Save limit"]},
 {k:"stats",t:"Last 30 days",items:[["Questions","86","staff testing"],["Marked helpful","91%","of rated answers"],["AI cost","$4.10","US dollars"]]});

/* ---------- Content ---------- */
P("trainings","content","trainings","Trainings","Every training in the app, live or draft.",{how:"new-training",act:[["New training","training-details",1],["Import","training-import"]],ask:["Which training do people stop halfway?","What is missing before Core can go live?","Who finished Start Here?"]},
 {k:"covers",items:[["12-Week Transformation","ok|Live","CK Members","84 lessons, 31 people","img/twelve-week-cover.jpg"],["24-Week Transformation","ok|Live","CK Members","168 lessons, 12 people","img/twenty-four-week-cover.jpg"],["CK Winter Challenge","info|Selected members","30 days","138 lessons, 12 people","img/winter-challenge-card.jpg"],["Start Here","ok|Live","Free","18 lessons, 143 people",""],["5 Days Core & Pelvic Foundation","info|Selected members","5 days","16 lessons, 9 people",""],["Foundation Strength & Sculpt","mute|Draft","Not published","1 lesson",""]]});
const tr={back:["trainings","Trainings"],tabs:"training",act:[["Check and publish",null,1]]};
P("training-outline","content","trainings","12-Week Transformation","Live for CK Members. Drag to reorder.",{...tr,how:"new-training"},
 {k:"outline",items:[["Phase 1: Foundation",null],["Week 1",["Day 1: Lower Body + Core|ok|Live","Day 2: Upper Body|ok|Live","Day 3: Full Body|ok|Live"]],["Week 2",["Day 1: Lower Body + Core|ok|Live","Day 2: Upper Body|warn|Video converting"]],["Phase 2: Build",null],["Week 5",["Day 1: Hinge and Pull|mute|Draft"]]]},
 {k:"form",w:2,t:"Day 1: Lower Body + Core",img:"img/twelve-week-cover.jpg",f:[F("Lesson title","text","Day 1: Lower Body + Core"),F("Video","file","day-1-lower-body.mp4"),F("Instructions","area","Warm up for 5 minutes. Rest 60 seconds between sets."),F("PDF or picture","file","No file")],b:["Save and publish","Save"]});
P("training-details","content","trainings","12-Week Transformation","Title, cover and who can see it.",{...tr,how:"selected-members"},
 {k:"form",w:2,t:"Details",f:[F("Title","text","12-Week Transformation"),F("One-line benefit","text","Get stronger in 12 weeks, at home or in the gym."),F("Level","select","Beginner",{o:["Beginner","Intermediate"]}),F("Access","radio","CK Members",{o:["Free","CK Members","Coach only"]}),F("Who can see this training","radio","All members",{o:["All members","Selected members only"]}),F("Description","area","Three sessions a week with Coach Chanveer.")],b:["Save details"]},
 {k:"check",t:"Ready to publish?",items:[["Title, level and cover",1],["Every week has lessons",1],["Every lesson has a video or instructions",0]]});
P("training-settings","content","trainings","12-Week Transformation","Instructor and how lessons play.",{...tr,how:"new-training"},
 {k:"form",w:2,t:"Instructor",f:[F("Name","text","Coach Chanveer"),F("Title","text","Strength coach, Chardikala Fitness"),F("About","area","Coaches women to get strong, with or without a gym."),F("Headshot","file","chanveer.jpg")],b:["Save instructor"]},
 {k:"toggles",t:"Learning",items:[["Play the next lesson by itself","",1],["Play the first lesson on opening","",0],["Mark complete when the video ends","",1]]});
P("training-progress","content","trainings","12-Week Transformation","Who started, who finished.",{...tr,how:"new-training"},
 {k:"stats",items:[["Enrolled","31","CK Members"],["Started","24","77%"],["Finished","2","6%"],["Average","28%","of lessons"]]},
 {k:"table",t:"Members",search:"Find a member",open:"member",cols:["Name","Progress","Last lesson","Last active"],rows:[["Simran Gill","22 of 84","Week 8, Day 1","Today"],["Priya Dhaliwal","40 of 84","Week 6, Day 2","Yesterday"],["Jasleen Virk","9 of 84","Week 3, Day 1","11 days ago"]]});
P("training-access","content","trainings","CK Winter Challenge","Only the people on this list see it.",{...tr,how:"selected-members"},
 {k:"table",t:"Selected members",cols:["Name","Added","Welcome email",""],rows:[["Simran Gill","Dec 13","ok|Sent Dec 13","btn|Remove"],["Meera Gill","Dec 15","mute|Not yet","btn|Remove"]]},
 {k:"form",t:"Add people",f:[F("Pick a member","text","",{h:"Start typing a name."}),F("Or paste emails","area","")],b:["Add people"]});
P("training-emails","content","trainings","12-Week Transformation","Welcome email and announcements.",{...tr,how:"selected-members"},
 {k:"form",t:"Welcome email",f:[F("Subject","text","Welcome to the 12-Week Transformation"),F("Message","area","Hi {{name}}, your training is open. Start with Day 1 and take it one session at a time."),F("Send it by itself to new people","check",1)],b:["Save","Send me a test"]},
 {k:"form",t:"Announce this training",f:[F("Who","select","All free members",{o:["People who have it","CK Members","All free members","Everyone"]}),F("Also show it in the app's bell","check",1),F("I am sure","check",0)],b:["Announce to 224 people"]});
P("training-preview","content","trainings","12-Week Transformation","What a member sees.",{...tr,how:"new-training",act:[["See as a free member",null],["See as a CK Member",null]]},
 {k:"phone",t:"On the phone",img:"img/twelve-week-cover.jpg",w:1,x:["12-Week Transformation","Get stronger in 12 weeks.","Week 1","Day 1: Lower Body + Core","Day 2: Upper Body","Day 3: Full Body"]},
 {k:"note",w:2,t:"A free member sees this instead",x:"This training is for members. The button says Ask about member access and opens the help form. No prices are shown in the app."});
P("training-import","content","trainings","Import a training","From a spreadsheet.",{how:"new-training",back:["trainings","Trainings"]},
 {k:"steps",t:"How it works",items:[["Download the template","One row per lesson","done"],["Fill in weeks, lessons and instructions","","now"],["Upload it","A draft is made, never published",""],["Add the videos","Lesson by lesson",""]]},
 {k:"form",t:"Upload",f:[F("Spreadsheet","file","No file"),F("Training name","text","")],b:["Make a draft"]});
P("videos","content","videos","Videos","Every lesson video and whether it is ready to play.",{how:"video",act:[["Prepare every video",null,1]],ask:["Are any videos stuck?","Which lessons have no video?"]},
 {k:"groups",items:[["Ready","231"],["Converting","2"],["Waiting","1"],["Needs attention","1"]]},
 {k:"table",t:"Videos",cols:["File","Lesson","State","Changed",""],rows:[["week-2-day-2.mp4","12-Week, Week 2, Day 2","warn|Converting","5 minutes ago",""],["core-day-4.mp4","5 Days Core, Day 4","ok|Ready","Dec 14",""],["hinge-pull.mp4","12-Week, Week 5, Day 1","bad|Failed","Dec 15","btn|Try again"]]});
P("meal-plans","content","meal-plans","Meal plans","One plan per diet, shown in My Week and on Home.",{how:"meal-plan",act:[["New plan",null,1]],ask:["Write a vegetarian plan for next week","When does the current plan end?"]},
 {k:"table",t:"Your plans",cols:["Plan","Diet","Shows","State"],rows:[["December week 3","Vegetarian","Dec 14 to 20","ok|Live"],["December week 3","Non-vegetarian","Dec 14 to 20","ok|Live"],["December week 4","Vegetarian","From Dec 21","mute|Draft"]]},
 {k:"form",w:2,t:"December week 4",f:[F("Diet","radio","Vegetarian",{o:["Vegetarian","Non-vegetarian"]}),F("Plan","area","# Breakfast\n- Besan chilla with curd\n# Lunch\n- Rajma, 1 cup rice, salad"),F("Shows from","date","2026-12-21"),F("Email and notify on","date","2026-12-21"),F("Published","check",0)],b:["Save plan"]},
 {k:"phone",t:"Preview",x:["December week 4","Vegetarian","Breakfast","Besan chilla with curd","Lunch","Rajma, 1 cup rice, salad"]});
P("banners","content","banners","Home banners","Pictures on members' Home, under today's workout.",{how:"banner",act:[["Add a banner",null,1]]},
 {k:"covers",items:[["Winter Challenge","ok|On","Until Jan 4","Opens the training","img/winter-challenge-card.jpg"],["12-Week Transformation","mute|Off","Free members","Opens the training","img/twelve-week-cover.jpg"]]},
 {k:"form",t:"New banner",f:[F("Picture, 1200 x 500","file","No file"),F("Opens","select","No link, picture only",{o:["No link, picture only","Trainings","My week"]}),F("From","date","2026-12-20"),F("Until","date","2027-01-04"),F("Who sees it","select","Everyone",{o:["Everyone","Free members","CK Members"]})],b:["Save banner"]});
P("tags","content","tags","Training tags","Labels that help members find the right training.",{how:"new-training"},
 {k:"tagset",items:[["Goal",["Get stronger","Build muscle","Lose weight","Core"]],["Place",["Home","Gym"]],["Equipment",["No equipment","Dumbbells","Barbell"]],["Level",["Beginner","Intermediate"]]]},
 {k:"form",t:"Add a tag",f:[F("Name","text",""),F("Group","select","Goal",{o:["Goal","Place","Equipment","Level"]})],b:["Add tag"]});

/* ---------- Messages ---------- */
P("whatsapp","messages","whatsapp","WhatsApp","Every chat with the CK number, with the lead beside it.",{how:"whatsapp",tabs:"whatsapp",act:[["New chat",null,1]],ask:["Write a reply to Deep","Which chats are waiting?"]},
 {k:"inbox",items:[["Deep Sohal","Is there a class on Saturdays?","10:42 AM",1],["Meera Gill","Thank you, see you Monday!","Yesterday",0],["Kiran Johal","Photo","Dec 14",0]],chat:[["m","Hi! I saw the reel. Is there a class on Saturdays?"],["a","Hi Deep! We train one to one in Surrey. Are you free for a quick call with Chanveer this week?"],["m","Yes, Friday works. Is there a class on Saturdays too?"]],draft:"Friday is great. Chanveer has 12:15 or 5:30 open, which one suits you? We can talk about Saturdays on the call.",left:"18 hours left to reply freely"});
P("whatsapp-setup","messages","whatsapp","WhatsApp","Connect the CK number. Owners and admins only.",{how:"whatsapp",tabs:"whatsapp"},
 {k:"steps",t:"Status: not connected yet",items:[["Create the Meta app","In the chardikalafitness business account","now"],["Paste the details below","App ID and App secret",""],["Add the webhook in Meta","Copy the address and the code",""],["Connect with Meta's pop-up","Have the phone in your hand",""]]},
 {k:"form",w:2,t:"Connection details",f:[F("Meta app ID","text",""),F("App secret","text","",{h:"Pasted by an owner. Kept encrypted and never shown again."}),F("Webhook address","text","https://app.chardikalafitness.com/api/whatsapp/webhook")],b:["Save","Check the connection"]});
const em={tabs:"email",act:[["Create campaign","email-new",1]],ask:["How did the last campaign do?","Email the 14 people who did not finish setup","Write a Winter Challenge email"]};
P("email","messages","email","Email","One-off emails, automatic series, and who opened what.",{...em,how:"email-results"},
 {k:"stats",items:[["Sent","1,204","last 30 days"],["Opened","38%","of delivered"],["Clicked","6%","of delivered"],["Unsubscribed","9","people"]]},
 {k:"line",w:2,t:"Sent and opened",x:days,s:[["Sent",[120,150,200,180,90,60,40]],["Opened",[41,66,72,61,40,22,18]]]},
 {k:"table",t:"Running now",cols:["Name","Waiting","Next"],rows:[["Invite follow-up","42","Today, 9:00 AM"],["Free app to CK Membership","61","Tomorrow"]]},
 {k:"table",t:"Recent campaigns",w:2,open:"email-result",cols:["Name","Sent","Opened","State"],rows:[["Launch","1,204","38%","ok|Sent"],["Winter Challenge","0","","mute|Draft"]]},
 {k:"facts",t:"Inbox health",items:[["Bounced","ok|0.8%"],["Spam reports","ok|None"],["Delivered","98%"]]});
P("email-campaigns","messages","email","Email","Every one-off email.",{...em,how:"email-campaign"},
 {k:"groups",items:[["All","9"],["Drafts","4"],["Scheduled","1"],["Sent","4"]]},
 {k:"table",t:"Campaigns",open:"email-result",cols:["Name","Who","When","Opened","State"],rows:[["Launch","Leads","Dec 5","38%","ok|Sent"],["Finish your setup","14 members","Dec 18, 9 AM","","info|Scheduled"],["Winter Challenge","Leads","","","mute|Draft"]]});
P("email-automations","messages","email","Email","Series that run by themselves.",{...em,how:"email-series"},
 {k:"table",t:"For leads and free members",open:"email-series",cols:["Series","Starts when","Emails","In it now","State"],rows:[["Invite follow-up","The launch email is sent","6","42","ok|On"],["Free app to CK Membership","Someone signs up free","8","61","ok|On"]]},
 {k:"table",t:"Sent by the app",open:"email-app",cols:["Email","Sent when"],rows:[["Welcome","Setup is finished"],["Card was declined","A payment fails"],["Weekly check-in","Monday morning"],["We miss you","3 quiet days"]]});
P("email-series","messages","email","Free app to CK Membership","8 emails over 30 days. On.",{how:"email-series",back:["email-automations","Automations"],act:[["Save",null,1],["Switch off",null]]},
 {k:"flow",t:"The journey",items:[["Starts","Someone signs up in the free app"],["Day 1","First week tips"],["Day 4","Stay consistent"],["Day 8","Meet the 12-Week Transformation"],["Day 12","What CK Membership includes"],["Stops","The person becomes a client or a member"]]},
 {k:"form",w:2,t:"Day 4 email",img:"img/twelve-week-cover.jpg",f:[F("Subject","text","The small habit that keeps you going"),F("Message","area","Hi {{name}}, pick two days this week and protect them."),F("Days after the last one","select","3 days",{o:["1 day","3 days","4 days"]})],b:["Save email","Send it to me"]});
P("email-app","messages","email","Emails the app sends","Welcome, receipts, check-ins. Their words are fixed; send yourself any of them.",{how:"email-series",back:["email-automations","Automations"]},
 {k:"table",t:"All of them",cols:["Email","Sent when",""],rows:[["Welcome","Setup is finished","btn|Send to me"],["Finish your setup","1, 3 and 6 days after signing up","btn|Send to me"],["Weekly check-in","Monday morning","btn|Send to me"],["We miss you","3 quiet days","btn|Send to me"],["Receipt","A membership payment","btn|Send to me"],["Card was declined","A payment fails","btn|Send to me"],["We replied","You answer a help request","btn|Send to me"]]});
P("email-new","messages","email","New campaign","Four steps. Nothing is sent before the last one.",{how:"email-campaign",back:["email-campaigns","Campaigns"]},
 {k:"steps",t:"",items:[["Who gets it","224 free members","done"],["The email","Template and words","now"],["Subject","",""],["Test and send","",""]]},
 {k:"form",t:"The email",f:[F("Template","select","New training",{o:["New training","Offer","News","Plain"]}),F("Heading","text","Winter Challenge starts January 5"),F("Message","area","Hi {{name}}, 30 days, one short session a day, with Coach Chanveer."),F("Photo","file","winter-challenge.jpg"),F("Button goes to","select","Trainings",{o:["Home","Trainings","My week"]})],b:["Next: subject","Save draft"]},
 {k:"mail",t:"Preview",img:"img/winter-challenge-card.jpg",x:["Winter Challenge starts January 5","Hi Simran, 30 days, one short session a day, with Coach Chanveer.","See the training"]});
P("email-result","messages","email","Launch","Sent December 5 to 1,204 leads.",{how:"email-results",back:["email-campaigns","Campaigns"],act:[["Send a follow-up email",null,1]]},
 {k:"funnel",t:"What happened",items:[["Sent",1204],["Delivered",1194],["Opened",454],["Clicked",72],["Joined the app",38]]},
 {k:"table",w:2,t:"People",search:"Find a person",cols:["Name","Opened","Clicked","Joined"],rows:[["Meera Gill","ok|Yes","ok|Yes","ok|Yes"],["Tania Rai","ok|Yes","mute|No","mute|No"],["Deep Sohal","mute|No","mute|No","mute|No"]]},
 {k:"table",t:"Follow up with",cols:["Group","People",""],rows:[["Clicked, not joined","34","btn|Preview"],["Opened, no click","382","btn|Preview"],["Did not open","740","btn|Preview"]]});
P("email-subscribers","messages","email","Email","Who you may email, and why.",{...em,how:"import-leads"},
 {k:"groups",items:[["Can email","1,541"],["Unsubscribed","9"],["No permission","24"]]},
 {k:"table",w:2,t:"People",tick:1,search:"Name or email",cols:["Name","Type","Permission","Last email"],rows:[["Meera Gill","Lead","ok|Agreed","Dec 5"],["Simran Gill","CK Member","ok|News on","Dec 14"],["Deep Sohal","Lead","mute|Not sure","Never"]]},
 {k:"bars",t:"Where they came from",items:[["Old system",1520,1600],["App sign-up",255,1600],["Website",41,1600]]});
P("email-templates","messages","email","Email","Start from one of these.",{...em,how:"email-campaign"},
 {k:"covers",items:[["New training","gold|Photo first","","Cover, three points, button","img/twelve-week-cover.jpg"],["Offer","gold|Offer box","","Heading, offer, end date","img/winter-challenge-card.jpg"],["Success story","mute|Text first","","Photo, quote, button",""],["Plain note","mute|Text only","","From Chanveer, no pictures",""]]});
P("email-reports","messages","email","Email","What works over time.",{...em,how:"email-results"},
 {k:"line",w:2,t:"Opens and clicks in the first 48 hours",x:["0h","8h","16h","24h","32h","40h","48h"],s:[["Opens",[0,160,240,310,360,410,430]],["Clicks",[0,22,38,49,58,64,69]]]},
 {k:"table",t:"Series",cols:["Series","Sent","Opened"],rows:[["Invite follow-up","610","31%"],["Free app to CK Membership","284","44%"]]},
 {k:"note",t:"Best time so far",x:"Emails sent at about 9 AM are opened the most. Sample line: the real page works this out from your own sends."});
P("push","messages","push","Push notifications","A message on members' phones. Tapping it opens the page you choose.",{how:"push",ask:["Push: Winter Challenge starts January 5","Who has notifications off?"]},
 {k:"stats",items:[["Notifications on","90","of 117 iPhone users"],["Sent by hand","0","last 30 days"],["Sent by reminders","1,240","last 30 days"]]},
 {k:"form",w:2,t:"New push",f:[F("Title","text","Winter Challenge starts January 5"),F("Message","area","30 days, one short session a day. Open the app to see Day 1."),F("Opens","select","Trainings",{o:["Home","Trainings","My week"]}),F("Who","radio","Everyone",{o:["Everyone","Free members","CK Members"]}),F("I am sure","check",0)],b:["Send to my phone only","Send to everyone"]},
 {k:"phone",t:"On the lock screen",lock:1,x:["Chardikala","Winter Challenge starts January 5","30 days, one short session a day. Open the app to see Day 1."]},
 {k:"table",t:"Sent before",cols:["Title","Who","When","Phones"],rows:[["No pushes sent by hand yet","","",""]]});
P("auto-push","messages","auto-push","Automatic pushes","Reminders that go out by themselves. At most three a day per member.",{how:"auto-push",ask:["Move the evening reminder to 8 PM","Which reminder gets opened most?"]},
 {k:"toggles",w:2,t:"The reminders",edit:1,items:[["Morning: next session","Every day, 7:00 AM",1],["Midday: water and meals","Every day, 12:00 PM",1],["Evening: how did today go?","Every day, 7:00 PM",1],["Weekly check-in","Monday, 9:00 AM",1],["Progress photos","Sunday, 6:00 PM",1],["Pick up where you left off","After 3 quiet days",1],["Monthly measurements","Once a month",1]]},
 {k:"form",t:"Asking again",f:[F("Ask people with notifications off","select","Every 3 days",{o:["Every 3 days","Every 7 days"]}),F("Stop after","select","10 times",{o:["5 times","10 times"]})],b:["Save"]},
 {k:"table",t:"Notifications blocked",cols:["Name","Asked",""],rows:[["Ritu Sharma","4 times","btn|Message"],["Amrit Toor","2 times","btn|Message"]]});
P("texts","messages","texts","Text messages","Welcome and missed-workout texts, through Twilio.",{how:"texts"},
 {k:"steps",t:"Before you switch it on",items:[["Paste the Twilio keys","Owner only","now"],["Register the sending number","In Twilio",""],["Send a test to yourself","",""]]},
 {k:"toggles",t:"Texts",items:[["Welcome text","Once, after setup is finished",0],["Missed-workout text","Only people who turned texts on",0]]},
 {k:"form",t:"Welcome text",f:[F("Message","area","Hi {{first_name}}, welcome to Chardikala Fitness! Reply STOP to opt out.")],b:["Save","Send me a test"]},
 {k:"form",t:"Twilio keys and limits",f:[F("Account SID","text",""),F("Auth token","text","",{h:"Pasted by an owner. Kept encrypted."}),F("Most texts a day","select","100",{o:["50","100","250"]})],b:["Save"]},
 {k:"table",t:"Recent texts",cols:["To","Text","State"],rows:[["No texts sent yet","",""]]});

/* ---------- Money ---------- */
P("payments","money","payments","Payments","Memberships that renew, and cards that failed.",{how:"payments",ask:["Who has a payment problem?","How many paid members do we have?"]},
 {k:"stats",items:[["Paying members","14","through Stripe"],["Complimentary","17","studio clients"],["Payment problems","1","needs a look"],["Ending this month","1","cancelled"]]},
 {k:"table",t:"Payment problems",open:"member",cols:["Name","What happened","Access ends"],rows:[["Navi Brar","bad|Card declined Dec 14","Dec 17"]]},
 {k:"table",t:"Active in Stripe",cols:["Name","Plan","Renews"],rows:[["Priya Dhaliwal","CK Membership","Jan 2"],["Gagan Atwal","CK Membership","Jan 11"]]},
 {k:"table",t:"Recent invoices",cols:["Name","Date","State"],rows:[["Priya Dhaliwal","Dec 2","ok|Paid"],["Navi Brar","Dec 14","bad|Failed"]]});
P("kpis","money","kpis","KPIs","The last 30 days, next to the 30 before.",{how:"kpis",ask:["Explain these numbers in plain words","Where do people get stuck?"]},
 {k:"stats",items:[["Sign-ups","214","up 40%"],["Finished setup","81%","up 6 points"],["Trained this month","62","up 12%"],["Became members","9","up 3"]]},
 {k:"line",w:2,t:"Day by day",x:days,s:[["Sign-ups",signups],["Workouts",workouts]]},
 {k:"bars",t:"Health of the business",items:[["Members active this week",20,31],["Did a check-in",8,31],["Finished first week",52,81]]},
 {k:"facts",t:"AI and video",items:[["Meal scans","118 this month"],["AI cost","$6.20 US"],["Video storage","74 GB"]]});

/* ---------- Settings ---------- */
P("settings","settings","settings","Settings","App-wide choices. Changes apply straight away.",{how:"switches"},
 {k:"toggles",t:"Feature switches",items:[["Community","Feed, posts and comments",0],["Calorie tracker","Meal photos and barcodes for CK Members",1],["New app design","Navy and white for every member",1]]},
 {k:"form",t:"Membership and support",f:[F("Support email","text","support@chardikalafitness.com"),F("Mailing address in emails","text","Surrey, BC"),F("Price text on the website","text","Not shown")],b:["Save"]},
 {k:"form",t:"Today's CK Score, points",f:[F("Workout","num","40"),F("Water","num","25"),F("Check-in","num","15"),F("Steps","num","10"),F("Weigh-in","num","10")],b:["Save points"]},
 {k:"form",t:"Calorie tracker",f:[F("AI scans a day","num","5")],b:["Save"]},
 {k:"table",t:"Extra AI scans",cols:["Member","Scans a day",""],rows:[["Simran Gill","Unlimited","btn|Change"]]},
 {k:"form",t:"Referral reward",f:[F("Message on Train with a friend","text","Bring a friend and train together.")],b:["Save"]});
P("assistant","settings","assistant","Assistant","What it drafts, who it alerts and what it remembers.",{how:"use-assistant",tabs:"assistant"},
 {k:"stats",items:[["Replies ready","3","waiting for you"],["Follow-ups today","2","of 6"],["Notes","5","it remembers"]]},
 {k:"form",t:"Alerts on your phone",f:[F("Send","radio","One combined alert",{o:["One alert each","One combined alert","Off"]}),F("Quiet from","select","9 PM",{o:["8 PM","9 PM","10 PM"]}),F("Until","select","8 AM",{o:["7 AM","8 AM"]})],b:["Save alerts"]},
 {k:"toggles",t:"Ready-made replies and follow-ups",items:[["Reply to new enquiries","",1],["Reply to help requests","",1],["Thank-you after a consultation","",1],["Nudge quiet leads","",1],["Check in with quiet members","",1]]},
 {k:"toggles",t:"Summaries",items:[["Morning summary","7 AM by email",1],["This week's plan","Monday, 8 AM",1]]});
P("learning","settings","assistant","Assistant","How it gets better, and what needs your OK.",{how:"teach-assistant",tabs:"assistant"},{k:"learning"});
P("calorie-test","settings","calorie-test","Calorie test","Check the AI's guess against a weighed meal.",{how:"use-assistant",act:[["Test a meal",null,1]]},
 {k:"stats",items:[["Meals tested","1","of 20 needed"],["Opus 5.5","No score yet","needs real weights"],["Sonnet 5.5","No score yet","needs real weights"]]},
 {k:"table",t:"Meals",cols:["Meal","Opus 5.5","Sonnet 5.5","Real"],rows:[["Roti, toor dal, paneer bhurji","702 kcal","690 kcal","btn|Add real value"]]},
 {k:"steps",t:"How to test",items:[["Weigh each food","Before you eat","now"],["Take one photo","From above, in good light",""],["Type the real numbers","From the packet or a food table",""]]});
P("android","settings","android","Android test app","The newest build, before it is in Google Play.",{how:"first-day",act:[["Download the app",null,1]]},
 {k:"facts",t:"Latest build",items:[["Version","1.0.2"],["Notifications","ok|Included"],["Opened on a test phone","ok|Passed"],["Link works for","15 minutes"]]},
 {k:"steps",t:"Install it",items:[["Open this page on the Android phone","","now"],["Tap Download the app","",""],["Allow installing from the browser","Android asks once",""],["Open it and sign in","Tap Allow for notifications",""]]});
P("crm","settings","crm","CRM sync","Optional copy of events to Toasted Media CRM.",{how:"new-lead"},
 {k:"note",t:"Not connected",x:"Leads already live in People, Leads. You only need this to copy events to another system."},
 {k:"table",t:"Latest events",cols:["Event","When","State"],rows:[["New sign-up","Today","mute|Not sent"],["Setup finished","Today","mute|Not sent"]]});
P("health","settings","health","Site health","Is everything working for members?",{how:"site-health",ask:["Did anything break today?"]},
 {k:"note",t:"All checks passed",x:"The last check ran after today's update and opened every visitor page.",tone:"ok"},
 {k:"table",t:"Checks after each update",cols:["When","Pages","Result"],rows:[["Today, 1:20 PM","Visitor","ok|Passed"],["Today, 11:05 AM","Visitor","ok|Passed"],["Yesterday","Visitor","ok|Passed"]]},
 {k:"table",t:"Errors people hit",cols:["Page","Times","Last seen"],rows:[["None in the last 7 days","",""]]});
P("audit","settings","audit","Audit log","Every sensitive action, newest first.",{how:"rules",act:[["Download CSV",null]]},
 {k:"table",t:"Actions",search:"Person or action",cols:["When","Who","Did what","To"],rows:[["Today, 1:32 PM","Kv","Gave a training","Simran Gill"],["Today, 11:20 AM","Chanveer","Opened photos","Simran Gill"],["Yesterday","Kv","Changed a feature switch","Calorie tracker"],["Dec 14","Chanveer","Sent a message","Ritu Sharma"]]});
/* ---------- Knowledge base ---------- */
P("guides","help","guides","Knowledge base","How to do every job in Admin, step by step.",{},{k:"guides"});
P("guide","help","guides","Guide","",{back:["guides","Knowledge base"]},{k:"guide"});
