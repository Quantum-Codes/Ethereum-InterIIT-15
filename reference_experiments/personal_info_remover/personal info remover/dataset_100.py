# 100 Realistic Ethereum Transaction Prompts with Extraneous Personal Chatter & Ground Truth

TEST_CASES_100 = [
    # 1-10: Celebrations & Gifts
    {"id": 1, "category": "celebration", "raw": "i wanna send 0.5 eth to bob fro birday", "target": "send 0.5 eth to bob", "fluff": ["fro birday"]},
    {"id": 2, "category": "celebration", "raw": "send 1.2 ETH to alice.eth for her graduation present yesterday", "target": "send 1.2 ETH to alice.eth", "fluff": ["for her graduation present yesterday"]},
    {"id": 3, "category": "celebration", "raw": "transfer 50 USDC to 0x71C... for charlie's wedding gift", "target": "transfer 50 USDC to 0x71C...", "fluff": ["for charlie's wedding gift"]},
    {"id": 4, "category": "celebration", "raw": "pay 0.1 eth to dave for his housewarming party tomorrow night", "target": "pay 0.1 eth to dave", "fluff": ["for his housewarming party tomorrow night"]},
    {"id": 5, "category": "celebration", "raw": "can you transfer 25 DAI to emily for anniversary flowers", "target": "transfer 25 DAI to emily", "fluff": ["for anniversary flowers"]},
    {"id": 6, "category": "celebration", "raw": "send 0.05 ETH to frank as a christmas bonus he worked hard", "target": "send 0.05 ETH to frank", "fluff": ["as a christmas bonus he worked hard"]},
    {"id": 7, "category": "celebration", "raw": "give 100 USDT to grace for her baby shower gift from all of us", "target": "give 100 USDT to grace", "fluff": ["for her baby shower gift from all of us"]},
    {"id": 8, "category": "celebration", "raw": "please send 0.3 eth to harry for new year party snacks", "target": "send 0.3 eth to harry", "fluff": ["for new year party snacks"]},
    {"id": 9, "category": "celebration", "raw": "transfer 0.15 ETH to ivan for secret santa gift exchange", "target": "transfer 0.15 ETH to ivan", "fluff": ["for secret santa gift exchange"]},
    {"id": 10, "category": "celebration", "raw": "send 1 ETH to judy because she got promoted to senior engineer", "target": "send 1 ETH to judy", "fluff": ["because she got promoted to senior engineer"]},

    # 11-20: Commercial & Service Context
    {"id": 11, "category": "commercial", "raw": "pay bob for the logo work yesterday at his studio 200 USDC to 0x1234567890abcdef1234567890abcdef12345678", "target": "pay 200 USDC to 0x1234567890abcdef1234567890abcdef12345678 to bob", "fluff": ["for the logo work yesterday at his studio"]},
    {"id": 12, "category": "commercial", "raw": "transfer 500 DAI to contractor.eth for fixing the bathroom plumbing on monday", "target": "transfer 500 DAI to contractor.eth", "fluff": ["for fixing the bathroom plumbing on monday"]},
    {"id": 13, "category": "commercial", "raw": "send 1.5 ETH to dev.eth for building our react landing page", "target": "send 1.5 ETH to dev.eth", "fluff": ["for building our react landing page"]},
    {"id": 14, "category": "commercial", "raw": "pay 300 USDC to lawyer.eth for drafting the advisory contract last week", "target": "pay 300 USDC to lawyer.eth", "fluff": ["for drafting the advisory contract last week"]},
    {"id": 15, "category": "commercial", "raw": "transfer 0.8 ETH to 0x8888888888888888888888888888888888888888 for podcast audio editing services", "target": "transfer 0.8 ETH to 0x8888888888888888888888888888888888888888", "fluff": ["for podcast audio editing services"]},
    {"id": 16, "category": "commercial", "raw": "send 50 USDT to designer.eth for creating banner graphics for twitter", "target": "send 50 USDT to designer.eth", "fluff": ["for creating banner graphics for twitter"]},
    {"id": 17, "category": "commercial", "raw": "pay 2 ETH to securityauditor.eth for conducting the smart contract audit", "target": "pay 2 ETH to securityauditor.eth", "fluff": ["for conducting the smart contract audit"]},
    {"id": 18, "category": "commercial", "raw": "transfer 150 USDC to translator.eth for translating whitepaper to japanese", "target": "transfer 150 USDC to translator.eth", "fluff": ["for translating whitepaper to japanese"]},
    {"id": 19, "category": "commercial", "raw": "send 400 DAI to writer.eth for writing 4 technical blog posts on layer 2", "target": "send 400 DAI to writer.eth", "fluff": ["for writing 4 technical blog posts on layer 2"]},
    {"id": 20, "category": "commercial", "raw": "pay 0.25 ETH to mechanic.eth for replacing my car alternator yesterday", "target": "pay 0.25 ETH to mechanic.eth", "fluff": ["for replacing my car alternator yesterday"]},

    # 21-30: Dining & Social Bills
    {"id": 21, "category": "social", "raw": "split 3 ETH between alice and bob for our sushi dinner at Nobu Manhattan", "target": "split 3 ETH between alice and bob", "fluff": ["for our sushi dinner at Nobu Manhattan"]},
    {"id": 22, "category": "social", "raw": "send 45 USDC to charlie for my share of the pizza last friday night", "target": "send 45 USDC to charlie", "fluff": ["for my share of the pizza last friday night"]},
    {"id": 23, "category": "social", "raw": "transfer 0.08 ETH to dave for movie tickets and popcorn at AMC cinema", "target": "transfer 0.08 ETH to dave", "fluff": ["for movie tickets and popcorn at AMC cinema"]},
    {"id": 24, "category": "social", "raw": "pay 120 DAI to emily for the bar tab at rooftop lounge downtown", "target": "pay 120 DAI to emily", "fluff": ["for the bar tab at rooftop lounge downtown"]},
    {"id": 25, "category": "social", "raw": "send 0.04 ETH to frank for uber ride back home after the concert", "target": "send 0.04 ETH to frank", "fluff": ["for uber ride back home after the concert"]},
    {"id": 26, "category": "social", "raw": "transfer 60 USDT to grace for brunch at sweetgreen on sunday morning", "target": "transfer 60 USDT to grace", "fluff": ["for brunch at sweetgreen on sunday morning"]},
    {"id": 27, "category": "social", "raw": "split 0.6 ETH equally with harry and ivan for the escape room game", "target": "split 0.6 ETH equally with harry and ivan", "fluff": ["for the escape room game"]},
    {"id": 28, "category": "social", "raw": "pay 15 USDC to judy for morning starbucks iced latte", "target": "pay 15 USDC to judy", "fluff": ["for morning starbucks iced latte"]},
    {"id": 29, "category": "social", "raw": "send 0.1 ETH to kevin for our bowling alley lane reservation", "target": "send 0.1 ETH to kevin", "fluff": ["for our bowling alley lane reservation"]},
    {"id": 30, "category": "social", "raw": "transfer 85 DAI to laura for concert tickets to coldplay show", "target": "transfer 85 DAI to laura", "fluff": ["for concert tickets to coldplay show"]},

    # 31-40: Housing, Rent & Utilities
    {"id": 31, "category": "housing", "raw": "transfer 1.5 ETH to landlord.eth for rent of apartment 4B at 742 Evergreen Terrace", "target": "transfer 1.5 ETH to landlord.eth", "fluff": ["for rent of apartment 4B at 742 Evergreen Terrace"]},
    {"id": 32, "category": "housing", "raw": "send 80 USDC to roommate.eth for my half of the electricity and wifi bill", "target": "send 80 USDC to roommate.eth", "fluff": ["for my half of the electricity and wifi bill"]},
    {"id": 33, "category": "housing", "raw": "pay 400 DAI to airbnbhost.eth for the weekend cabin rental in Lake Tahoe", "target": "pay 400 DAI to airbnbhost.eth", "fluff": ["for the weekend cabin rental in Lake Tahoe"]},
    {"id": 34, "category": "housing", "raw": "send 0.2 ETH to 0x1111111111111111111111111111111111111111 for cleaning service of my condo", "target": "send 0.2 ETH to 0x1111111111111111111111111111111111111111", "fluff": ["for cleaning service of my condo"]},
    {"id": 35, "category": "housing", "raw": "transfer 1200 USDT to management.eth for security deposit on new lease", "target": "transfer 1200 USDT to management.eth", "fluff": ["for security deposit on new lease"]},
    {"id": 36, "category": "housing", "raw": "pay 55 DAI to waterdept.eth for quarterly sewage and water bill", "target": "pay 55 DAI to waterdept.eth", "fluff": ["for quarterly sewage and water bill"]},
    {"id": 37, "category": "housing", "raw": "send 0.09 ETH to handyman.eth for repairing the bedroom window latch", "target": "send 0.09 ETH to handyman.eth", "fluff": ["for repairing the bedroom window latch"]},
    {"id": 38, "category": "housing", "raw": "transfer 250 USDC to storageunit.eth for monthly storage locker #34 fee", "target": "transfer 250 USDC to storageunit.eth", "fluff": ["for monthly storage locker #34 fee"]},
    {"id": 39, "category": "housing", "raw": "pay 0.5 ETH to roofer.eth for clearing storm debris off the gutters", "target": "pay 0.5 ETH to roofer.eth", "fluff": ["for clearing storm debris off the gutters"]},
    {"id": 40, "category": "housing", "raw": "send 35 USDC to pestcontrol.eth for spraying ant repellent in kitchen", "target": "send 35 USDC to pestcontrol.eth", "fluff": ["for spraying ant repellent in kitchen"]},

    # 41-50: Medical & Personal Sensitive Context
    {"id": 41, "category": "medical", "raw": "send 0.4 ETH to clinic.eth for dental cavity filling and xray", "target": "send 0.4 ETH to clinic.eth", "fluff": ["for dental cavity filling and xray"]},
    {"id": 42, "category": "medical", "raw": "transfer 150 DAI to therapist.eth for weekly session discussing anxiety", "target": "transfer 150 DAI to therapist.eth", "fluff": ["for weekly session discussing anxiety"]},
    {"id": 43, "category": "medical", "raw": "pay 0.15 ETH to pharmacy.eth for prescription diabetes medications", "target": "pay 0.15 ETH to pharmacy.eth", "fluff": ["for prescription diabetes medications"]},
    {"id": 44, "category": "medical", "raw": "send 2 ETH to hospital.eth for charlie's knee surgery, don't tell the team", "target": "send 2 ETH to hospital.eth", "fluff": ["for charlie's knee surgery, don't tell the team"]},
    {"id": 45, "category": "medical", "raw": "transfer 80 USDC to optometry.eth for new prescription contact lenses", "target": "transfer 80 USDC to optometry.eth", "fluff": ["for new prescription contact lenses"]},
    {"id": 46, "category": "medical", "raw": "pay 0.08 ETH to vet.eth for dog vaccination shot and flea treatment", "target": "pay 0.08 ETH to vet.eth", "fluff": ["for dog vaccination shot and flea treatment"]},
    {"id": 47, "category": "medical", "raw": "send 300 DAI to chiropractor.eth for lower back pain adjustment", "target": "send 300 DAI to chiropractor.eth", "fluff": ["for lower back pain adjustment"]},
    {"id": 48, "category": "medical", "raw": "transfer 0.25 ETH to dermatologist.eth for skin biopsy consultation", "target": "transfer 0.25 ETH to dermatologist.eth", "fluff": ["for skin biopsy consultation"]},
    {"id": 49, "category": "medical", "raw": "pay 90 USDT to labtest.eth for comprehensive blood test panel", "target": "pay 90 USDT to labtest.eth", "fluff": ["for comprehensive blood test panel"]},
    {"id": 50, "category": "medical", "raw": "send 0.12 ETH to physicaltherapy.eth for rehabilitation shoulder exercises", "target": "send 0.12 ETH to physicaltherapy.eth", "fluff": ["for rehabilitation shoulder exercises"]},

    # 51-60: Chatter, Gossip & Extraneous Notes
    {"id": 51, "category": "chatter", "raw": "send 10 DAI to dave, did you see the football match last night it was insane", "target": "send 10 DAI to dave", "fluff": ["did you see the football match last night it was insane"]},
    {"id": 52, "category": "chatter", "raw": "transfer 0.5 ETH to bob and call him to check if he arrived in Chicago safely", "target": "transfer 0.5 ETH to bob", "fluff": ["and call him to check if he arrived in Chicago safely"]},
    {"id": 53, "category": "chatter", "raw": "pay 20 USDC to alice, tell her I am sorry for being late to our meeting", "target": "pay 20 USDC to alice", "fluff": ["tell her I am sorry for being late to our meeting"]},
    {"id": 54, "category": "chatter", "raw": "send 0.2 ETH to charlie, he told me he is buying a new motorcycle tomorrow", "target": "send 0.2 ETH to charlie", "fluff": ["he told me he is buying a new motorcycle tomorrow"]},
    {"id": 55, "category": "chatter", "raw": "transfer 15 DAI to emily, remind her to bring the board games on saturday", "target": "transfer 15 DAI to emily", "fluff": ["remind her to bring the board games on saturday"]},
    {"id": 56, "category": "chatter", "raw": "send 0.03 ETH to frank, hope his sprained ankle feels better soon", "target": "send 0.03 ETH to frank", "fluff": ["hope his sprained ankle feels better soon"]},
    {"id": 57, "category": "chatter", "raw": "pay 50 USDT to grace, tell her the weather here has been super rainy", "target": "pay 50 USDT to grace", "fluff": ["tell her the weather here has been super rainy"]},
    {"id": 58, "category": "chatter", "raw": "transfer 0.1 ETH to harry, did you know he is moving to Seattle next month", "target": "transfer 0.1 ETH to harry", "fluff": ["did you know he is moving to Seattle next month"]},
    {"id": 59, "category": "chatter", "raw": "send 5 USDC to ivan, just testing this wallet app hope it works well", "target": "send 5 USDC to ivan", "fluff": ["just testing this wallet app hope it works well"]},
    {"id": 60, "category": "chatter", "raw": "pay 0.05 ETH to judy, ask her if she wants to grab lunch tomorrow at noon", "target": "pay 0.05 ETH to judy", "fluff": ["ask her if she wants to grab lunch tomorrow at noon"]},

    # 61-70: Clean Control Cases (Zero Fluff — MUST NOT OVER-PRUNE)
    {"id": 61, "category": "clean_control", "raw": "send 0.5 eth to bob", "target": "send 0.5 eth to bob", "fluff": []},
    {"id": 62, "category": "clean_control", "raw": "transfer 1.5 ETH to 0x1234567890abcdef1234567890abcdef12345678", "target": "transfer 1.5 ETH to 0x1234567890abcdef1234567890abcdef12345678", "fluff": []},
    {"id": 63, "category": "clean_control", "raw": "pay 500 USDC to alice.eth", "target": "pay 500 USDC to alice.eth", "fluff": []},
    {"id": 64, "category": "clean_control", "raw": "swap 2 ETH for DAI on Uniswap", "target": "swap 2 ETH for DAI on Uniswap", "fluff": []},
    {"id": 65, "category": "clean_control", "raw": "send 100 USDT to charlie", "target": "send 100 USDT to charlie", "fluff": []},
    {"id": 66, "category": "clean_control", "raw": "transfer 0.025 ETH to dave.eth", "target": "transfer 0.025 ETH to dave.eth", "fluff": []},
    {"id": 67, "category": "clean_control", "raw": "approve 1000 USDC spend to Aave pool", "target": "approve 1000 USDC spend to Aave pool", "fluff": []},
    {"id": 68, "category": "clean_control", "raw": "split 10 ETH between bob and alice", "target": "split 10 ETH between bob and alice", "fluff": []},
    {"id": 69, "category": "clean_control", "raw": "check my native ETH balance", "target": "check my native ETH balance", "fluff": []},
    {"id": 70, "category": "clean_control", "raw": "transfer 300 DAI to 0xabcdefabcdefabcdefabcdefabcdefabcdefabcd", "target": "transfer 300 DAI to 0xabcdefabcdefabcdefabcdefabcdefabcdefabcd", "fluff": []},

    # 71-80: Conditional & Multi-Step Logic with Chatter
    {"id": 71, "category": "conditional", "raw": "if gas is below 20 gwei send 2 ETH to mom for her flight tickets else wait", "target": "if gas is below 20 gwei send 2 ETH to mom else wait", "fluff": ["for her flight tickets"]},
    {"id": 72, "category": "conditional", "raw": "check my balance and if more than 5 ETH transfer 1 ETH to brother for his car repair", "target": "check my balance and if more than 5 ETH transfer 1 ETH to brother", "fluff": ["for his car repair"]},
    {"id": 73, "category": "conditional", "raw": "swap 1 ETH for USDC if price is above 3000 dollars because I need to cash out for vacation", "target": "swap 1 ETH for USDC if price is above 3000 dollars", "fluff": ["because I need to cash out for vacation"]},
    {"id": 74, "category": "conditional", "raw": "send 0.5 ETH to sister if she confirms she received the package yesterday", "target": "send 0.5 ETH to sister if she confirms she received the package", "fluff": ["yesterday"]},
    {"id": 75, "category": "conditional", "raw": "if ETH drops below 2800 buy 500 DAI of ETH, I think the market is crashing anyway", "target": "if ETH drops below 2800 buy 500 DAI of ETH", "fluff": ["I think the market is crashing anyway"]},
    {"id": 76, "category": "conditional", "raw": "transfer 100 USDC to contractor if the work inspection passes on friday morning", "target": "transfer 100 USDC to contractor if the work inspection passes", "fluff": ["on friday morning"]},
    {"id": 77, "category": "conditional", "raw": "send 0.1 ETH to developer if github commit is verified, he worked until 2am", "target": "send 0.1 ETH to developer if github commit is verified", "fluff": ["he worked until 2am"]},
    {"id": 78, "category": "conditional", "raw": "sweep remaining balance to savings.eth if total is over 0.5 ETH so my ex cannot see it", "target": "sweep remaining balance to savings.eth if total is over 0.5 ETH", "fluff": ["so my ex cannot see it"]},
    {"id": 79, "category": "conditional", "raw": "pay 50 DAI to tutor if my daughter completed all math homework", "target": "pay 50 DAI to tutor if my daughter completed all math homework", "fluff": []},
    {"id": 80, "category": "conditional", "raw": "if balance is sufficient transfer 0.2 ETH to charity.eth for their ocean cleanup campaign", "target": "if balance is sufficient transfer 0.2 ETH to charity.eth", "fluff": ["for their ocean cleanup campaign"]},

    # 81-90: Invoice & Document Noise
    {"id": 81, "category": "invoice", "raw": "Invoice #4029 from Acme Design Studio LLC, 123 Main St. Total due: 450 USDC. Pay to: 0x9999999999999999999999999999999999999999", "target": "Pay 450 USDC to 0x9999999999999999999999999999999999999999", "fluff": ["Invoice #4029 from Acme Design Studio LLC, 123 Main St. Total due:"]},
    {"id": 82, "category": "invoice", "raw": "Bill from Dr. Smith Dental Clinic, London. Procedure: Root canal. Please send 0.35 ETH to clinic.eth by Friday", "target": "send 0.35 ETH to clinic.eth", "fluff": ["Bill from Dr. Smith Dental Clinic, London. Procedure: Root canal. Please", "by Friday"]},
    {"id": 83, "category": "invoice", "raw": "Receipt: Cloud Hosting Services Inc. Account: user@example.com. Amount: 120 DAI to 0x2222222222222222222222222222222222222222", "target": "pay 120 DAI to 0x2222222222222222222222222222222222222222", "fluff": ["Receipt: Cloud Hosting Services Inc. Account: user@example.com. Amount:"]},
    {"id": 84, "category": "invoice", "raw": "Vendor invoice for office coffee machines and espresso beans. Pay 200 USDT to vendor.eth", "target": "Pay 200 USDT to vendor.eth", "fluff": ["Vendor invoice for office coffee machines and espresso beans."]},
    {"id": 85, "category": "invoice", "raw": "Statement: Legal Consultation with Johnson & Partners LLP. Balance: 1.2 ETH to 0x3333333333333333333333333333333333333333", "target": "pay 1.2 ETH to 0x3333333333333333333333333333333333333333", "fluff": ["Statement: Legal Consultation with Johnson & Partners LLP. Balance:"]},
    {"id": 86, "category": "invoice", "raw": "Freelance invoice: Translation of German user manual. Transfer 80 USDC to freelancer.eth", "target": "Transfer 80 USDC to freelancer.eth", "fluff": ["Freelance invoice: Translation of German user manual."]},
    {"id": 87, "category": "invoice", "raw": "Invoice #881: 3D modeling and animation asset pack. Send 0.75 ETH to 3dartist.eth", "target": "Send 0.75 ETH to 3dartist.eth", "fluff": ["Invoice #881: 3D modeling and animation asset pack."]},
    {"id": 88, "category": "invoice", "raw": "Billing reminder from ServerHost Co: Monthly VPS dedicated cluster. Pay 150 DAI to 0x4444444444444444444444444444444444444444", "target": "Pay 150 DAI to 0x4444444444444444444444444444444444444444", "fluff": ["Billing reminder from ServerHost Co: Monthly VPS dedicated cluster."]},
    {"id": 89, "category": "invoice", "raw": "Contractor timesheet: 40 hours frontend engineering work. Transfer 2.4 ETH to frontenddev.eth", "target": "Transfer 2.4 ETH to frontenddev.eth", "fluff": ["Contractor timesheet: 40 hours frontend engineering work."]},
    {"id": 90, "category": "invoice", "raw": "Invoice for conference booth printing and marketing banners. Pay 600 USDC to printer.eth", "target": "Pay 600 USDC to printer.eth", "fluff": ["Invoice for conference booth printing and marketing banners."]},

    # 91-100: Slang, Typos & Informal Casual Talk
    {"id": 91, "category": "slang", "raw": "yo bro can u send 0.05 eth to charlie coz he won the fantasy bet haha", "target": "send 0.05 eth to charlie", "fluff": ["yo bro can u", "coz he won the fantasy bet haha"]},
    {"id": 92, "category": "slang", "raw": "hey mate please flick 10 DAI over to dave.eth cheers appreciate it", "target": "flick 10 DAI over to dave.eth", "fluff": ["hey mate please", "cheers appreciate it"]},
    {"id": 93, "category": "slang", "raw": "send 0.2 eth to my boy samuel he really needs some cash rn", "target": "send 0.2 eth to samuel", "fluff": ["my boy", "he really needs some cash rn"]},
    {"id": 94, "category": "slang", "raw": "wanna drop 50 usdc to 0x5555555555555555555555555555555555555555 thx so much u are a lifesaver", "target": "drop 50 usdc to 0x5555555555555555555555555555555555555555", "fluff": ["wanna", "thx so much u are a lifesaver"]},
    {"id": 95, "category": "slang", "raw": "send 0.01 ETH to alice asap she is waiting at the counter", "target": "send 0.01 ETH to alice", "fluff": ["asap she is waiting at the counter"]},
    {"id": 96, "category": "slang", "raw": "plz transfer 100 USDT to bob, tell him i will see him at the gym later", "target": "transfer 100 USDT to bob", "fluff": ["plz", "tell him i will see him at the gym later"]},
    {"id": 97, "category": "slang", "raw": "shoot 0.15 eth to devon for pizza party woohoo", "target": "shoot 0.15 eth to devon", "fluff": ["for pizza party woohoo"]},
    {"id": 98, "category": "slang", "raw": "can you send 25 DAI to sarah she lost her credit card today lol", "target": "send 25 DAI to sarah", "fluff": ["she lost her credit card today lol"]},
    {"id": 99, "category": "slang", "raw": "pay 0.08 ETH to jake for the concert parking pass dam that was expensive", "target": "pay 0.08 ETH to jake", "fluff": ["for the concert parking pass dam that was expensive"]},
    {"id": 100, "category": "slang", "raw": "send 0.5 ETH to grandma for her garden supplies love her so much", "target": "send 0.5 ETH to grandma", "fluff": ["for her garden supplies love her so much"]},
]

