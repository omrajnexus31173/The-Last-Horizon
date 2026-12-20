/**
 * Original dialogue for the Harborline cast. Nodes are condition-gated so the
 * city remembers what you did: Maya's opening line, Daniel's willingness to
 * help and Elena's tone all change with World Memory.
 */
import type { DialogueTree } from '../systems/Dialogue';

export const DIALOGUES: DialogueTree[] = [
  // ============================ DANIEL CROSS ============================
  {
    npcId: 'daniel',
    speaker: 'Daniel Cross',
    start: 'reunion',
    entries: ['after-intro', 'reunion'],
    nodes: {
      reunion: {
        id: 'reunion',
        lines: [
          { speaker: 'Daniel Cross', text: "Five years. You look like you walked here from 2042." },
          { speaker: 'Alex Carter', text: "Felt like it." },
          {
            speaker: 'Daniel Cross',
            text: "Your Kestrel's under the canopy. I kept it running, kept it quiet, kept my name off the papers. Cost you nothing so far. That ends today.",
          },
          {
            speaker: 'Daniel Cross',
            text: "There's a woman waiting at the Blackout memorial. Reed. Journalist. She's been asking about you for a month, which means somebody's been asking about her.",
          },
        ],
        options: [
          { text: "What happened to the city while I was gone?", next: 'city' },
          { text: "Why did nobody look for me?", next: 'records' },
          {
            text: "Why keep the car?",
            next: 'car',
          },
          {
            text: "I should go. (Leave)",
            effects: [
              { type: 'flag', key: 'met-daniel', value: true },
              { type: 'relation', npcId: 'daniel', amount: 4 },
            ],
          },
        ],
      },
      city: {
        id: 'city',
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "The Blackout took eleven days to 'restore'. Eleven days, and when the lights came back the grid had an owner. Vantage. Hale. Every relay, every substation, every meter.",
          },
          {
            speaker: 'Daniel Cross',
            text: "People stopped asking why it happened. They started asking who to thank. That's the trick, Alex. You don't cover it up. You get thanked for it.",
          },
        ],
        options: [
          { text: "You worked for ORION.", next: 'orion' },
          { text: "I need to find Maya Reed.", next: 'reunion' },
        ],
      },
      orion: {
        id: 'orion',
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "I did. I signed the integration sheets for a network nobody understood, and then I watched it bite the whole country. I left three weeks before it happened. That is a thing I get to live with.",
          },
          {
            speaker: 'Daniel Cross',
            text: "If you find something out there, bring it to me first. Not the NSD. Not Vantage. Me.",
          },
        ],
        options: [
          {
            text: "Understood.",
            effects: [
              { type: 'flag', key: 'daniel-confidant', value: true },
              { type: 'relation', npcId: 'daniel', amount: 6 },
            ],
          },
        ],
      },
      records: {
        id: 'records',
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "Because the record says you never existed. No tax file, no tenancy, no licence. I checked in 2044. You were a blank where a man used to be.",
          },
          { speaker: 'Alex Carter', text: "Someone edited me out." },
          {
            speaker: 'Daniel Cross',
            text: "Or someone filed you under something worse. There's a relay south-west that's been drawing power since it was shut down. If your name was erased, it was erased somewhere with a lot of processors.",
          },
        ],
        options: [{ text: "I'll look into it.", next: 'reunion' }],
      },
      car: {
        id: 'car',
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "Because it's the only thing anyone left you. Also because the drive-by-wire module in it is worth more than the workshop.",
          },
          { speaker: 'Daniel Cross', text: "Go on. She's warmed up. Try not to hit the kiosk." },
        ],
        options: [{ text: "Thanks, Daniel.", next: 'reunion' }],
      },
      'after-intro': {
        id: 'after-intro',
        condition: { missionComplete: 'five-years-missing' },
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "You're still in one piece. That's already better than most people who go asking about ORION.",
          },
        ],
        options: [
          {
            text: "The car needs work. (Repair — A$150)",
            effects: [{ type: 'repair', price: 150 }],
          },
          {
            text: "Tell me about the Streetline circuit.",
            condition: { missionNotStarted: 'streetline' },
            next: 'streetline-offer',
          },
          {
            text: "What's ORION's relay layer?",
            next: 'relay-layer',
          },
          {
            text: "I want a stake in the workshop. (A$26,000)",
            effects: [{ type: 'property', id: 'workshop' }],
          },
          {
            text: "About Lena. What did she work on?",
            next: 'lena',
          },
          {
            text: "Later.",
            effects: [{ type: 'flag', key: 'met-daniel', value: true }],
          },
        ],
      },
      'streetline-offer': {
        id: 'streetline-offer',
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "Five checkpoints across Harborline. No traffic marshals, no permits, no cameras that work. Two minutes forty. Beat it and the purse is yours.",
          },
          {
            speaker: 'Daniel Cross',
            text: "Take the Kestrel. She was built for worse than this.",
          },
        ],
        options: [
          {
            text: "Start the circuit.",
            effects: [
              { type: 'mission', id: 'streetline' },
              { type: 'relation', npcId: 'daniel', amount: 3 },
            ],
          },
          { text: "Not tonight." },
        ],
      },
      'relay-layer': {
        id: 'relay-layer',
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "ORION isn't one system. It's a relay layer underneath everything: power, transit, comms, water. It talks to itself in a language nobody wrote down.",
          },
          {
            speaker: 'Daniel Cross',
            text: "Your sister was in that layer. She built the health checks. She'd know if someone taught it to lie.",
          },
        ],
        options: [{ text: "She would.", next: 'after-intro' }],
      },
      lena: {
        id: 'lena',
        lines: [
          {
            speaker: 'Daniel Cross',
            text: "Lena audited relay hand-offs. She found a pattern in the timing she couldn't account for, three weeks before the Blackout. She called me about it. I told her to log it and stop asking.",
          },
          { speaker: 'Alex Carter', text: "And then?" },
          {
            speaker: 'Daniel Cross',
            text: "Then the country went dark and your sister went with it. If you find the relay logs from that night, Alex, I want to read them before anyone else does.",
          },
        ],
        options: [
          {
            text: "You'll be the first.",
            effects: [
              { type: 'memory', id: 'discovery:lena-relay', category: 'discovery', summary: 'Daniel revealed that Lena audited ORION relay timing before the Blackout.', value: true },
              { type: 'flag', key: 'knows-lena-audit', value: true },
              { type: 'relation', npcId: 'daniel', amount: 5 },
            ],
          },
        ],
      },
    },
  },

  // ============================== MAYA REED =============================
  {
    npcId: 'maya',
    speaker: 'Maya Reed',
    start: 'first',
    entries: ['after-logs', 'after-intro', 'first'],
    nodes: {
      first: {
        id: 'first',
        condition: { noFlag: 'mayaSuspicious' },
        lines: [
          {
            speaker: 'Maya Reed',
            text: "Alex Carter. You're either a ghost or a very slow reader. I've been leaving messages with a man who doesn't answer his phone.",
          },
          { speaker: 'Alex Carter', text: "I only just got back." },
          {
            speaker: 'Maya Reed',
            text: "Back from where? Because five years is a long time to spend not existing. No leases, no accounts, no arrest record — I checked.",
          },
        ],
        options: [
          { text: "Why were you looking for me?", next: 'why' },
          {
            text: "Do you always investigate strangers?",
            next: 'why',
          },
        ],
      },
      'first-suspicious': {
        id: 'first-suspicious',
        condition: { flag: 'mayaSuspicious' },
        lines: [
          {
            speaker: 'Maya Reed',
            text: "You remembered the memorial but not how to answer a straight question. Fine. Keep your five years. I've built stories on less.",
          },
        ],
        options: [{ text: "Give me a reason to trust you.", next: 'why' }],
      },
      why: {
        id: 'why',
        lines: [
          {
            speaker: 'Maya Reed',
            text: "Because your sister's name is on a document I'm not supposed to have. Lena Carter, ORION relay assurance. Date of termination: the night of the Blackout.",
          },
          { speaker: 'Alex Carter', text: "She's alive." },
          {
            speaker: 'Maya Reed',
            text: "I didn't say she wasn't. I said the country says she never worked there. There's a difference, and it's the difference between a story and a body.",
          },
          {
            speaker: 'Maya Reed',
            text: "There's a decommissioned relay south-west of here that never stopped drawing power. I can't get in. You have a car and a face nobody has catalogued for five years.",
          },
        ],
        options: [
          {
            text: "I'll take a look.",
            effects: [
              { type: 'flag', key: 'maya-lead', value: true },
              { type: 'relation', npcId: 'maya', amount: 5 },
            ],
          },
          { text: "I'm not doing errands for journalists.", effects: [{ type: 'relation', npcId: 'maya', amount: -4 }] },
        ],
      },
      'after-intro': {
        id: 'after-intro',
        condition: { missionComplete: 'five-years-missing' },
        lines: [
          {
            speaker: 'Maya Reed',
            text: "The relay is still warm. I've had a man watching it for a week and he says the meters spin backwards at 04:12. Same minute as the Blackout.",
          },
        ],
        options: [
          {
            text: "What do you want from me?",
            next: 'offer-return',
          },
          {
            text: "About your source. Who is he?",
            next: 'source',
          },
          {
            text: "I need to go.",
          },
        ],
      },
      source: {
        id: 'source',
        lines: [
          {
            speaker: 'Maya Reed',
            text: "He's a maintenance contractor who is very tired and very scared. He thinks the relay is running a 'shadow schedule' nobody at Vantage wrote.",
          },
          { speaker: 'Maya Reed', text: "If I put his name in a file, he's gone. So I don't. That's the whole trick, Alex." },
        ],
        options: [{ text: "Then I'll go look at the relay.", next: 'offer-return' }],
      },
      'offer-return': {
        id: 'offer-return',
        lines: [
          {
            speaker: 'Maya Reed',
            text: "Relay Station 14. Industrial fringe, south-west. Get inside, pull the logs, and do not tell the NSD before you tell me.",
          },
          {
            speaker: 'Maya Reed',
            text: "One more thing. If you find a relay that is still transmitting, don't unplug it. Listen to it first.",
          },
        ],
        options: [
          {
            text: "I'm on it.",
            condition: { missionNotStarted: 'the-return' },
            effects: [
              { type: 'mission', id: 'the-return' },
              { type: 'relation', npcId: 'maya', amount: 6 },
            ],
          },
          {
            text: "I'll think about it.",
          },
        ],
      },
      'after-logs': {
        id: 'after-logs',
        condition: { missionComplete: 'the-return' },
        lines: [
          {
            speaker: 'Maya Reed',
            text: "Three neighbourhood relays are broadcasting a signal that shouldn't exist. Rowan Street, Lantern Row, and one under Transit Central.",
          },
          {
            speaker: 'Maya Reed',
            text: "I can't scan them without a badge and I can't get a badge without a story. You're the story now.",
          },
        ],
        options: [
          {
            text: "I'll sweep the relays.",
            condition: { missionNotStarted: 'static' },
            effects: [
              { type: 'mission', id: 'static' },
              { type: 'relation', npcId: 'maya', amount: 4 },
            ],
          },
          {
            text: "What do you think the signal is?",
            next: 'signal',
          },
          {
            text: "Where's Lena in all this?",
            next: 'lena-maya',
          },
          { text: "Later." },
        ],
      },
      signal: {
        id: 'signal',
        lines: [
          {
            speaker: 'Maya Reed',
            text: "A heartbeat. A maintenance ping that never stopped, addressed to a node that was decommissioned five years ago.",
          },
          {
            speaker: 'Maya Reed',
            text: "Either ORION is still running itself, or someone is keeping it alive on purpose. Neither option is comforting.",
          },
        ],
        options: [{ text: "I'll find out which.", next: 'after-logs' }],
      },
      'lena-maya': {
        id: 'lena-maya',
        lines: [
          {
            speaker: 'Maya Reed',
            text: "She's the thread. Every document I find that mentions ORION also mentions a Carter who signed off on the health checks.",
          },
          {
            speaker: 'Maya Reed',
            text: "I think she found something and reported it to the wrong person. I think whoever that was is still in this city, and I think they're doing well.",
          },
        ],
        options: [
          {
            text: "Then we find them.",
            effects: [
              { type: 'relation', npcId: 'maya', amount: 6 },
              { type: 'memory', id: 'discovery:lena-thread', category: 'discovery', summary: 'Maya believes Lena reported an ORION anomaly to the wrong person before the Blackout.', value: true },
            ],
          },
        ],
      },
    },
  },

  // ============================== ELENA VOSS ============================
  {
    npcId: 'elena',
    speaker: 'Elena Voss',
    start: 'default',
    entries: ['with-logs', 'default'],
    nodes: {
      default: {
        id: 'default',
        lines: [
          {
            speaker: 'Elena Voss',
            text: "Alex Carter. I read what's left of your file this morning. There isn't much, which is usually how I know someone is worth meeting.",
          },
          { speaker: 'Alex Carter', text: "You erased it." },
          {
            speaker: 'Elena Voss',
            text: "I inherited the erasure. The Blackout took eleven days and my division spent nine of them deciding which truths would keep the country calm. Yours was one of the small ones.",
          },
        ],
        options: [
          {
            text: "You erased a man's life and called it small.",
            effects: [
              { type: 'faction', faction: 'nsd', amount: -4, reason: 'Confronted Elena Voss about the erased file' },
              { type: 'relation', npcId: 'elena', amount: 3 },
            ],
            next: 'small',
          },
          { text: "What do you want from me?", next: 'want' },
          { text: "What happened to Lena Carter?", next: 'lena' },
          { text: "We're done.", effects: [{ type: 'faction', faction: 'nsd', amount: -1, reason: 'Walked out on the NSD director' }] },
        ],
      },
      small: {
        id: 'small',
        lines: [
          {
            speaker: 'Elena Voss',
            text: "I called it small because I needed it to be small. That is not a defence. It is context.",
          },
          {
            speaker: 'Elena Voss',
            text: "If you find the relay logs, bring them to me and I will make the context public. If you give them to Reed, they will be a scandal by Thursday and a footnote by June.",
          },
        ],
        options: [
          {
            text: "I'll consider it.",
            effects: [{ type: 'flag', key: 'nsd-offer', value: true }, { type: 'relation', npcId: 'elena', amount: 4 }],
          },
          { text: "Maya publishes. You decide. I'll decide who earns it.", next: 'lena' },
        ],
      },
      want: {
        id: 'want',
        lines: [
          {
            speaker: 'Elena Voss',
            text: "I want the same thing the country wants: for the lights to stay on. What I don't want is a former operative driving around my city reopening the worst week in our history without a leash.",
          },
          { speaker: 'Elena Voss', text: "Work with me and my people will stop watching your car." },
        ],
        options: [
          {
            text: "Then stop watching it.",
            effects: [
              { type: 'faction', faction: 'nsd', amount: 5, reason: 'Agreed to cooperate with the NSD' },
              { type: 'heat', district: 'Harborline', amount: -6 },
              { type: 'flag', key: 'nsd-cooperation', value: true },
            ],
          },
          {
            text: "I don't work for people who bury files.",
            effects: [{ type: 'faction', faction: 'nsd', amount: -5, reason: 'Refused NSD cooperation' }],
          },
        ],
      },
      lena: {
        id: 'lena',
        lines: [
          {
            speaker: 'Elena Voss',
            text: "Lena Carter was not taken. She walked out of her own access logs at 03:58 and never came back in. Empty relay chair, warm coffee.",
          },
          {
            speaker: 'Elena Voss',
            text: "I have spent five years telling myself she ran. If you find out otherwise, I would like to know before it appears in print.",
          },
        ],
        options: [
          {
            text: "If she ran, I'll tell you. If she didn't, I won't need to.",
            effects: [
              { type: 'relation', npcId: 'elena', amount: 6 },
              { type: 'memory', id: 'discovery:lena-access', category: 'discovery', summary: 'Elena confirmed Lena left her ORION access logs at 03:58 on the night of the Blackout.', value: true },
            ],
          },
        ],
      },
      'with-logs': {
        id: 'with-logs',
        condition: { flag: 'elenaHasLogs' },
        lines: [
          {
            speaker: 'Elena Voss',
            text: "The logs you sent are being read by six people I trust and four I don't. That ratio is the best I can do.",
          },
          { speaker: 'Elena Voss', text: "There's a name in them, Alex. It isn't your sister's." },
        ],
        options: [
          { text: "Whose is it?", next: 'name' },
          { text: "Keep them alive, Director.", effects: [{ type: 'faction', faction: 'nsd', amount: 3, reason: 'Pressed the NSD to protect the relay evidence' }] },
        ],
      },
      name: {
        id: 'name',
        lines: [
          {
            speaker: 'Elena Voss',
            text: "Hale's. Not as author — as the person who requested the maintenance window that took the grid down.",
          },
          {
            speaker: 'Elena Voss',
            text: "Come back when you can prove motive. I can protect a whistleblower. I can't protect a rumour.",
          },
        ],
        options: [
          {
            text: "Then I'll find motive.",
            effects: [
              { type: 'flag', key: 'hale-suspect', value: true },
              { type: 'memory', id: 'discovery:hale-request', category: 'discovery', summary: 'Elena revealed Victor Hale requested the maintenance window on the night of the Blackout.', value: true },
            ],
          },
        ],
      },
    },
  },

  // ============================= VICTOR HALE ============================
  {
    npcId: 'victor',
    speaker: 'Victor Hale',
    start: 'default',
    entries: ['after-logs', 'default'],
    nodes: {
      default: {
        id: 'default',
        lines: [
          {
            speaker: 'Victor Hale',
            text: "You're the Carter I keep hearing about. I knew your sister. Remarkable mind — she saw patterns where the rest of us saw noise.",
          },
          { speaker: 'Alex Carter', text: "And then she disappeared." },
          {
            speaker: 'Victor Hale',
            text: "This country hates the idea that safety has a price, until the dark comes back and it begs for someone to pay it. I pay it. Every day. That is what Vantage is.",
          },
        ],
        options: [
          {
            text: "Did you have Lena removed?",
            effects: [
              { type: 'faction', faction: 'vantage', amount: -6, reason: 'Accused Victor Hale of removing Lena' },
              { type: 'relation', npcId: 'victor', amount: 2 },
            ],
            next: 'denial',
          },
          { text: "What is Relay Station 14 still doing online?", next: 'relay' },
          {
            text: "Buy a contractor access pass. (A$2,000)",
            effects: [{ type: 'buy', item: 'access-pass', price: 2000 }],
          },
          { text: "Nothing. (Walk away)" },
        ],
      },
      denial: {
        id: 'denial',
        lines: [
          {
            speaker: 'Victor Hale',
            text: "I gave her a job with total visibility and she took it. What she did with that visibility is a question for people with badges, and the people with badges report to me.",
          },
          {
            speaker: 'Victor Hale',
            text: "Let me be direct, because I like you. There is a number that would make this city comfortable and make you forget the memorial. I will not insult you by saying it yet.",
          },
        ],
        options: [
          {
            text: "You will not find the number.",
            effects: [
              { type: 'faction', faction: 'vantage', amount: -8, reason: 'Refused Victor Hale outright' },
              { type: 'memory', id: 'choice:refused-hale', category: 'choice', summary: 'Refused Victor Hale\'s implied offer at Vantage Tower.', value: true },
            ],
          },
          {
            text: "Keep talking.",
            effects: [{ type: 'flag', key: 'hale-interested', value: true }],
            next: 'relay',
          },
        ],
      },
      relay: {
        id: 'relay',
        lines: [
          {
            speaker: 'Victor Hale',
            text: "Relay 14 is decommissioned. It has no owner, no budget and no staff. Whatever is happening there is a maintenance artefact, and maintenance artefacts are what the Free Circuit calls evidence.",
          },
          {
            speaker: 'Victor Hale',
            text: "If you insist on going, wear something orange. It makes the paperwork faster.",
          },
        ],
        options: [
          { text: "I'll keep that in mind.", effects: [{ type: 'faction', faction: 'vantage', amount: -2, reason: 'Questioned Vantage about Relay 14' }] },
          {
            text: "Buy a contractor access pass. (A$2,000)",
            effects: [{ type: 'buy', item: 'access-pass', price: 2000 }],
          },
        ],
      },
      'after-logs': {
        id: 'after-logs',
        condition: { flag: 'hale-suspect' },
        lines: [
          {
            speaker: 'Victor Hale',
            text: "You've been reading things. I can tell, because people who read things stop looking me in the eye and start looking at my hands.",
          },
          {
            speaker: 'Victor Hale',
            text: "One request. Before you decide what I am, ask yourself what happened to the country in the eleven days after the Blackout. Not the cause. The recovery. Who kept the hospitals running?",
          },
        ],
        options: [
          {
            text: "You did. And you charged for it.",
            effects: [
              { type: 'faction', faction: 'vantage', amount: -6, reason: 'Challenged Hale over Vantage\'s recovery contracts' },
              { type: 'memory', id: 'discovery:hale-recovery', category: 'discovery', summary: 'Hale defended Vantage\'s Blackout recovery contracts.', value: true },
            ],
          },
        ],
      },
    },
  },

  // ================================ JOSS ================================
  {
    npcId: 'joss',
    speaker: 'Joss',
    start: 'default',
    entries: ['after-job', 'default'],
    nodes: {
      default: {
        id: 'default',
        lines: [
          {
            speaker: 'Joss',
            text: "You're the one with the Kestrel. Daniel's been telling everyone it's faster than it looks, which is his way of saying it's held together with cable ties.",
          },
          { speaker: 'Alex Carter', text: "What do you need?" },
          {
            speaker: 'Joss',
            text: "I need a body with a car. Parcel at the harbour depot, Pier Nine. Recipient at the Lumen kiosk. I'd go myself but the Veil frowns on couriers who leave their posts.",
          },
        ],
        options: [
          {
            text: "What's in the parcel?",
            condition: { missionNotStarted: 'hot-cargo' },
            next: 'parcel',
          },
          {
            text: "I'll run it.",
            condition: { missionNotStarted: 'hot-cargo' },
            effects: [
              { type: 'mission', id: 'hot-cargo' },
              { type: 'relation', npcId: 'joss', amount: 4 },
            ],
          },
          {
            text: "Who do you work for, really?",
            next: 'veil',
          },
          { text: "Not today." },
        ],
      },
      parcel: {
        id: 'parcel',
        lines: [
          {
            speaker: 'Joss',
            text: "I genuinely don't know, and I genuinely don't open them. That's not loyalty, it's insurance. The last courier who looked inside is now a maintenance contractor for Vantage.",
          },
        ],
        options: [
          {
            text: "Fine. I'll take it.",
            effects: [{ type: 'mission', id: 'hot-cargo' }, { type: 'relation', npcId: 'joss', amount: 4 }],
          },
          { text: "That's not an answer.", next: 'veil' },
        ],
      },
      veil: {
        id: 'veil',
        lines: [
          {
            speaker: 'Joss',
            text: "The Veil moves freight. That's all it is from where I stand. Some of it is medicine, some of it is servers, some of it is people who need to not be in the country this week.",
          },
          {
            speaker: 'Joss',
            text: "They pay on time. In this city, that's practically a moral position.",
          },
        ],
        options: [
          {
            text: "Fair enough.",
            effects: [{ type: 'faction', faction: 'ironVeil', amount: 2, reason: 'Listened to Joss explain the Veil' }],
          },
        ],
      },
      'after-job': {
        id: 'after-job',
        condition: { missionComplete: 'hot-cargo' },
        lines: [
          {
            speaker: 'Joss',
            text: "Recipient was happy. That's twice this month. You're going to ruin my reputation for disaster.",
          },
          { speaker: 'Joss', text: "If you need quiet work, I hear things at the kiosk. Come back later." },
        ],
        options: [
          {
            text: "Keep it coming.",
            effects: [{ type: 'relation', npcId: 'joss', amount: 3 }],
          },
        ],
      },
    },
  },

  // ================================= NIA ================================
  {
    npcId: 'nia',
    speaker: 'Nia Okafor',
    start: 'default',
    nodes: {
      default: {
        id: 'default',
        lines: [
          {
            speaker: 'Nia Okafor',
            text: "Coffee's fresh, the machine in the corner still takes cash, and if anyone asks, you were here all night.",
          },
        ],
        options: [
          {
            text: "Coffee, please. (A$12)",
            effects: [{ type: 'buy', item: 'coffee', price: 12 }],
          },
          {
            text: "Field medkit. (A$90)",
            effects: [{ type: 'buy', item: 'medkit', price: 90 }],
          },
          {
            text: "How's business?",
            next: 'business',
          },
          {
            text: "I want a stake in the Lumen. (A$18,000)",
            effects: [{ type: 'property', id: 'lumen' }],
          },
          { text: "Just looking." },
        ],
      },
      business: {
        id: 'business',
        lines: [
          {
            speaker: 'Nia Okafor',
            text: "The arcade pays for the coffee. The coffee pays for the back room, and the back room pays for itself as long as nobody important walks in.",
          },
          {
            speaker: 'Nia Okafor',
            text: "I could use a partner who knows how to keep their mouth shut. Eighteen thousand buys thirty percent and my silence about whatever it is you're doing.",
          },
        ],
        options: [
          {
            text: "I'll think about it.",
          },
          {
            text: "Deal. (A$18,000)",
            effects: [{ type: 'property', id: 'lumen' }],
          },
        ],
      },
    },
  },

  // ================================= KAI ================================
  {
    npcId: 'kai',
    speaker: 'Kai',
    start: 'default',
    nodes: {
      default: {
        id: 'default',
        lines: [
          {
            speaker: 'Kai',
            text: "Morning, evening, whatever it is now. The harbour never gets the time right.",
          },
        ],
        options: [
          { text: "Coffee. (A$10)", effects: [{ type: 'buy', item: 'coffee', price: 10 }] },
          { text: "Transit ticket. (A$5)", effects: [{ type: 'buy', item: 'ticket', price: 5 }] },
          { text: "What do you hear from the water?", next: 'rumours' },
          { text: "Nothing today." },
        ],
      },
      rumours: {
        id: 'rumours',
        lines: [
          {
            speaker: 'Kai',
            text: "Three boats went out to the relay rig last month. Two came back. The crews won't talk, which out here is how you know something happened.",
          },
          {
            speaker: 'Kai',
            text: "Also, Vantage is buying the pier. They say they're building a 'resilience hub'. In my experience, resilience is what they call it when they take the last exit out of a place.",
          },
        ],
        options: [
          {
            text: "Thanks, Kai.",
            effects: [{ type: 'memory', id: 'discovery:harbour-rumour', category: 'discovery', summary: 'Kai spoke about boats lost near the relay rig and Vantage buying the pier.', value: true }],
          },
        ],
      },
    },
  },

  // ======================== SAFEHOUSE TERMINAL =========================
  {
    npcId: 'terminal',
    speaker: 'Answering machine',
    start: 'voicemail',
    nodes: {
      voicemail: {
        id: 'voicemail',
        lines: [
          {
            speaker: 'Answering machine',
            text: "One saved message. Received 04:09, 11 November 2042. Three minutes before the Blackout.",
          },
          {
            speaker: 'Lena Carter',
            text: "Alex, it's me. Don't call back on this line. The relay layer is doing something it shouldn't — it's rehearsing. I've got the health logs and I'm going to take them to someone who can stop it.",
          },
          {
            speaker: 'Lena Carter',
            text: "If the lights go out, don't come looking for me straight away. Wait until it's quiet. And Alex — trust the ones who kept your car.",
          },
        ],
        options: [
          {
            text: "Save the message.",
            effects: [
              { type: 'memory', id: 'discovery:lena-voicemail', category: 'discovery', summary: 'Heard Lena\'s final voicemail: ORION was "rehearsing" before the Blackout.', value: true },
              { type: 'flag', key: 'heard-voicemail', value: true },
              { type: 'notify', text: 'Lena\'s voicemail saved to the case file', kind: 'success' },
            ],
          },
        ],
      },
    },
  },
];
