/**
 * Seed: A1 — Unit Greetings & Introductions
 *
 * 5 lessons, total ~1h content.
 * Mỗi lesson có 6-8 exercises (mix 3 types).
 *
 * Naming convention:
 *   Lesson ID:  lesson_a1_greet_<NN>
 *   Exercise ID: ex_a1_greet_<lessonNN>_<exNN>
 */

import type { SeedCourse } from './types';

export const courseA1Greetings: SeedCourse = {
  id: 'course_a1',
  level: 'A1',
  title: 'Khóa A1 — Người mới bắt đầu',
  description: 'Học những điều cơ bản nhất của tiếng Anh.',
  sortOrder: 1,
  units: [
    {
      id: 'unit_a1_greet',
      title: 'Lời chào & Giới thiệu',
      description: 'Học cách chào hỏi và giới thiệu bản thân.',
      icon: '👋',
      sortOrder: 1,
      lessons: [
        // ==================================================
        // LESSON 1: Lời chào cơ bản
        // ==================================================
        {
          id: 'lesson_a1_greet_01',
          title: 'Lời chào cơ bản',
          description: 'Hello, Hi, Hey — khi nào dùng từ nào?',
          sortOrder: 1,
          estimatedMinutes: 5,
          exercises: [
            {
              id: 'ex_a1_greet_01_001',
              type: 'vocabulary',
              content: {
                word: 'Hello',
                meaning: 'Xin chào',
                pronunciation: '/həˈloʊ/',
                exampleSentence: 'Hello, nice to meet you.',
                exampleTranslation: 'Xin chào, rất vui được gặp bạn.',
                imageEmoji: '👋',
              },
            },
            {
              id: 'ex_a1_greet_01_002',
              type: 'vocabulary',
              content: {
                word: 'Hi',
                meaning: 'Chào (thân mật)',
                pronunciation: '/haɪ/',
                exampleSentence: 'Hi, how are you?',
                exampleTranslation: 'Chào, bạn khỏe không?',
                imageEmoji: '🙋',
              },
            },
            {
              id: 'ex_a1_greet_01_003',
              type: 'vocabulary',
              content: {
                word: 'Goodbye',
                meaning: 'Tạm biệt',
                pronunciation: '/ɡʊdˈbaɪ/',
                exampleSentence: 'Goodbye, see you tomorrow.',
                exampleTranslation: 'Tạm biệt, hẹn gặp ngày mai.',
                imageEmoji: '👋',
              },
            },
            {
              id: 'ex_a1_greet_01_004',
              type: 'multiple_choice',
              content: {
                question: 'What does "Hello" mean?',
                questionVi: 'Từ "Hello" nghĩa là gì?',
                options: ['Xin chào', 'Tạm biệt', 'Cảm ơn', 'Xin lỗi'],
                correctIndex: 0,
                explanation: 'Hello dùng để chào ai đó khi gặp mặt.',
              },
            },
            {
              id: 'ex_a1_greet_01_005',
              type: 'multiple_choice',
              content: {
                question: 'Which word means "tạm biệt"?',
                questionVi: 'Từ nào nghĩa là "tạm biệt"?',
                options: ['Hello', 'Hi', 'Goodbye', 'Hey'],
                correctIndex: 2,
                explanation: 'Goodbye = Tạm biệt. Dùng khi chia tay.',
              },
            },
            {
              id: 'ex_a1_greet_01_006',
              type: 'fill_blank',
              content: {
                sentence: '_____, my friends!',
                correctAnswers: ['Hello', 'Hi', 'Hey'],
                hint: 'Lời chào thân thiện',
                translation: 'Chào các bạn!',
              },
            },
            {
              id: 'ex_a1_greet_01_007',
              type: 'fill_blank',
              content: {
                sentence: '_____, see you tomorrow!',
                correctAnswers: ['Goodbye', 'Bye'],
                hint: 'Lời tạm biệt',
                translation: 'Tạm biệt, hẹn gặp ngày mai!',
              },
            },
          ],
        },

        // ==================================================
        // LESSON 2: Chào theo thời gian trong ngày
        // ==================================================
        {
          id: 'lesson_a1_greet_02',
          title: 'Chào theo thời gian',
          description: 'Good morning, Good afternoon, Good evening, Good night.',
          sortOrder: 2,
          estimatedMinutes: 6,
          exercises: [
            {
              id: 'ex_a1_greet_02_001',
              type: 'vocabulary',
              content: {
                word: 'Good morning',
                meaning: 'Chào buổi sáng',
                pronunciation: '/ɡʊd ˈmɔːr.nɪŋ/',
                exampleSentence: 'Good morning, everyone!',
                exampleTranslation: 'Chào buổi sáng mọi người!',
                imageEmoji: '🌅',
              },
            },
            {
              id: 'ex_a1_greet_02_002',
              type: 'vocabulary',
              content: {
                word: 'Good afternoon',
                meaning: 'Chào buổi chiều',
                pronunciation: '/ɡʊd ˌæf.tərˈnuːn/',
                exampleSentence: 'Good afternoon, Mr. Smith.',
                exampleTranslation: 'Chào buổi chiều, ông Smith.',
                imageEmoji: '☀️',
              },
            },
            {
              id: 'ex_a1_greet_02_003',
              type: 'vocabulary',
              content: {
                word: 'Good evening',
                meaning: 'Chào buổi tối',
                pronunciation: '/ɡʊd ˈiːv.nɪŋ/',
                exampleSentence: 'Good evening, ladies and gentlemen.',
                exampleTranslation: 'Chào buổi tối, quý vị.',
                imageEmoji: '🌆',
              },
            },
            {
              id: 'ex_a1_greet_02_004',
              type: 'vocabulary',
              content: {
                word: 'Good night',
                meaning: 'Chúc ngủ ngon',
                pronunciation: '/ɡʊd naɪt/',
                exampleSentence: 'Good night, sweet dreams.',
                exampleTranslation: 'Chúc ngủ ngon, mơ đẹp nhé.',
                imageEmoji: '🌙',
              },
            },
            {
              id: 'ex_a1_greet_02_005',
              type: 'multiple_choice',
              content: {
                question: 'It is 9 AM. Which greeting is correct?',
                questionVi: 'Bây giờ là 9h sáng. Lời chào nào đúng?',
                options: ['Good night', 'Good morning', 'Good evening', 'Goodbye'],
                correctIndex: 1,
                explanation: 'Good morning dùng từ sáng sớm đến trưa (~12h).',
              },
            },
            {
              id: 'ex_a1_greet_02_006',
              type: 'multiple_choice',
              content: {
                question: 'It is 8 PM. What do you say?',
                questionVi: 'Bây giờ 8h tối. Bạn nói gì?',
                options: ['Good morning', 'Good afternoon', 'Good evening', 'Good night'],
                correctIndex: 2,
                explanation: 'Good evening dùng từ ~5h chiều đến khi đi ngủ.',
              },
            },
            {
              id: 'ex_a1_greet_02_007',
              type: 'fill_blank',
              content: {
                sentence: '_____ everyone, welcome to our morning meeting!',
                correctAnswers: ['Good morning'],
                hint: 'Bắt đầu buổi họp sáng',
                translation: 'Chào buổi sáng mọi người, chào mừng đến buổi họp!',
              },
            },
            {
              id: 'ex_a1_greet_02_008',
              type: 'fill_blank',
              content: {
                sentence: 'Mom: "_____, dear. Sweet dreams."',
                correctAnswers: ['Good night'],
                hint: 'Trước khi đi ngủ',
                translation: 'Mẹ: "Chúc ngủ ngon con yêu. Mơ đẹp nhé."',
              },
            },
          ],
        },

        // ==================================================
        // LESSON 3: Hỏi thăm sức khỏe
        // ==================================================
        {
          id: 'lesson_a1_greet_03',
          title: 'Hỏi thăm sức khỏe',
          description: '"How are you?" và cách trả lời.',
          sortOrder: 3,
          estimatedMinutes: 6,
          exercises: [
            {
              id: 'ex_a1_greet_03_001',
              type: 'vocabulary',
              content: {
                word: 'How are you?',
                meaning: 'Bạn khỏe không?',
                pronunciation: '/haʊ ɑːr juː/',
                exampleSentence: 'Hi Tom! How are you?',
                exampleTranslation: 'Chào Tom! Bạn khỏe không?',
                imageEmoji: '🤔',
              },
            },
            {
              id: 'ex_a1_greet_03_002',
              type: 'vocabulary',
              content: {
                word: "I'm fine, thank you",
                meaning: 'Tôi khỏe, cảm ơn',
                pronunciation: '/aɪm faɪn θæŋk juː/',
                exampleSentence: "I'm fine, thank you. And you?",
                exampleTranslation: 'Tôi khỏe, cảm ơn. Còn bạn?',
                imageEmoji: '😊',
              },
            },
            {
              id: 'ex_a1_greet_03_003',
              type: 'vocabulary',
              content: {
                word: 'Not bad',
                meaning: 'Cũng không tệ',
                pronunciation: '/nɒt bæd/',
                exampleSentence: 'Not bad, just a little tired.',
                exampleTranslation: 'Cũng được, chỉ hơi mệt.',
                imageEmoji: '😐',
              },
            },
            {
              id: 'ex_a1_greet_03_004',
              type: 'multiple_choice',
              content: {
                question: 'Friend: "How are you?" — Best polite response?',
                questionVi: 'Bạn: "How are you?" — Cách trả lời lịch sự nhất?',
                options: [
                  'Yes please.',
                  "I'm fine, thank you.",
                  'My name is John.',
                  'Goodbye.',
                ],
                correctIndex: 1,
                explanation: '"I\'m fine, thank you" là câu trả lời chuẩn và lịch sự.',
              },
            },
            {
              id: 'ex_a1_greet_03_005',
              type: 'multiple_choice',
              content: {
                question: 'What does "How are you?" mean?',
                questionVi: '"How are you?" nghĩa là gì?',
                options: [
                  'Bạn tên gì?',
                  'Bạn bao nhiêu tuổi?',
                  'Bạn khỏe không?',
                  'Bạn ở đâu?',
                ],
                correctIndex: 2,
                explanation: 'How are you? = hỏi thăm tình trạng sức khỏe/tinh thần.',
              },
            },
            {
              id: 'ex_a1_greet_03_006',
              type: 'fill_blank',
              content: {
                sentence: 'A: How are you?  B: I\'m _____, thank you.',
                correctAnswers: ['fine', 'good', 'great', 'okay', 'ok'],
                hint: 'Cảm thấy ổn',
                translation: 'A: Bạn khỏe không?  B: Tôi khỏe, cảm ơn.',
              },
            },
            {
              id: 'ex_a1_greet_03_007',
              type: 'fill_blank',
              content: {
                sentence: 'How _____ you today?',
                correctAnswers: ['are'],
                hint: 'Động từ to-be cho "you"',
                translation: 'Hôm nay bạn thế nào?',
              },
            },
          ],
        },

        // ==================================================
        // LESSON 4: Giới thiệu tên
        // ==================================================
        {
          id: 'lesson_a1_greet_04',
          title: 'Giới thiệu tên',
          description: '"My name is..." và "What is your name?"',
          sortOrder: 4,
          estimatedMinutes: 7,
          exercises: [
            {
              id: 'ex_a1_greet_04_001',
              type: 'vocabulary',
              content: {
                word: 'name',
                meaning: 'Tên',
                pronunciation: '/neɪm/',
                exampleSentence: 'My name is Anna.',
                exampleTranslation: 'Tên tôi là Anna.',
                imageEmoji: '📛',
              },
            },
            {
              id: 'ex_a1_greet_04_002',
              type: 'vocabulary',
              content: {
                word: 'My name is...',
                meaning: 'Tên tôi là...',
                pronunciation: '/maɪ neɪm ɪz/',
                exampleSentence: 'My name is Khang.',
                exampleTranslation: 'Tên tôi là Khang.',
                imageEmoji: '🙋',
              },
            },
            {
              id: 'ex_a1_greet_04_003',
              type: 'vocabulary',
              content: {
                word: 'What is your name?',
                meaning: 'Bạn tên gì?',
                pronunciation: '/wɒt ɪz jɔːr neɪm/',
                exampleSentence: 'Hello! What is your name?',
                exampleTranslation: 'Xin chào! Bạn tên gì?',
                imageEmoji: '❓',
              },
            },
            {
              id: 'ex_a1_greet_04_004',
              type: 'vocabulary',
              content: {
                word: 'Nice to meet you',
                meaning: 'Rất vui được gặp bạn',
                pronunciation: '/naɪs tuː miːt juː/',
                exampleSentence: 'Nice to meet you, Sarah.',
                exampleTranslation: 'Rất vui được gặp bạn, Sarah.',
                imageEmoji: '🤝',
              },
            },
            {
              id: 'ex_a1_greet_04_005',
              type: 'multiple_choice',
              content: {
                question: 'How do you ask someone\'s name in English?',
                questionVi: 'Cách hỏi tên ai đó bằng tiếng Anh?',
                options: [
                  'How old are you?',
                  'What is your name?',
                  'Where are you from?',
                  'How are you?',
                ],
                correctIndex: 1,
              },
            },
            {
              id: 'ex_a1_greet_04_006',
              type: 'multiple_choice',
              content: {
                question: 'A: "Nice to meet you." — Best reply?',
                questionVi: 'A: "Rất vui được gặp bạn." — Trả lời tốt nhất?',
                options: [
                  'Goodbye!',
                  'Nice to meet you too.',
                  'I am fine.',
                  'Yes please.',
                ],
                correctIndex: 1,
                explanation: '"Nice to meet you too" — phép lịch sự khi đáp lễ.',
              },
            },
            {
              id: 'ex_a1_greet_04_007',
              type: 'fill_blank',
              content: {
                sentence: 'My _____ is John.',
                correctAnswers: ['name'],
                hint: 'Cái mà mọi người gọi bạn',
                translation: 'Tên tôi là John.',
              },
            },
            {
              id: 'ex_a1_greet_04_008',
              type: 'fill_blank',
              content: {
                sentence: 'What is _____ name?',
                correctAnswers: ['your'],
                hint: 'Đại từ sở hữu của "bạn"',
                translation: 'Tên bạn là gì?',
              },
            },
          ],
        },

        // ==================================================
        // LESSON 5: Hỏi quốc tịch
        // ==================================================
        {
          id: 'lesson_a1_greet_05',
          title: 'Hỏi về quốc tịch',
          description: '"Where are you from?" và cách trả lời.',
          sortOrder: 5,
          estimatedMinutes: 7,
          exercises: [
            {
              id: 'ex_a1_greet_05_001',
              type: 'vocabulary',
              content: {
                word: 'Where are you from?',
                meaning: 'Bạn đến từ đâu?',
                pronunciation: '/wer ɑːr juː frʌm/',
                exampleSentence: 'Hi! Where are you from?',
                exampleTranslation: 'Chào! Bạn từ đâu đến?',
                imageEmoji: '🌍',
              },
            },
            {
              id: 'ex_a1_greet_05_002',
              type: 'vocabulary',
              content: {
                word: "I'm from Vietnam",
                meaning: 'Tôi đến từ Việt Nam',
                pronunciation: '/aɪm frʌm ˌvjet.nɑːm/',
                exampleSentence: "I'm from Vietnam. Where are you from?",
                exampleTranslation: 'Tôi từ Việt Nam. Còn bạn?',
                imageEmoji: '🇻🇳',
              },
            },
            {
              id: 'ex_a1_greet_05_003',
              type: 'vocabulary',
              content: {
                word: 'country',
                meaning: 'Quốc gia',
                pronunciation: '/ˈkʌn.tri/',
                exampleSentence: 'Vietnam is a beautiful country.',
                exampleTranslation: 'Việt Nam là một quốc gia đẹp.',
                imageEmoji: '🗺️',
              },
            },
            {
              id: 'ex_a1_greet_05_004',
              type: 'vocabulary',
              content: {
                word: 'city',
                meaning: 'Thành phố',
                pronunciation: '/ˈsɪt.i/',
                exampleSentence: 'I live in Ho Chi Minh City.',
                exampleTranslation: 'Tôi sống ở Thành phố Hồ Chí Minh.',
                imageEmoji: '🏙️',
              },
            },
            {
              id: 'ex_a1_greet_05_005',
              type: 'multiple_choice',
              content: {
                question: '"Where are you from?" means:',
                questionVi: '"Where are you from?" nghĩa là:',
                options: [
                  'Bạn bao nhiêu tuổi?',
                  'Bạn tên gì?',
                  'Bạn đến từ đâu?',
                  'Bạn đi đâu?',
                ],
                correctIndex: 2,
              },
            },
            {
              id: 'ex_a1_greet_05_006',
              type: 'multiple_choice',
              content: {
                question: 'How would you answer "Where are you from?"',
                questionVi: 'Bạn trả lời "Where are you from?" thế nào?',
                options: [
                  'My name is Khang.',
                  "I'm fine, thank you.",
                  "I'm from Vietnam.",
                  'Good morning.',
                ],
                correctIndex: 2,
                explanation: 'Trả lời bằng cấu trúc "I\'m from [country/city]".',
              },
            },
            {
              id: 'ex_a1_greet_05_007',
              type: 'fill_blank',
              content: {
                sentence: "I'm _____ Vietnam.",
                correctAnswers: ['from'],
                hint: 'Giới từ chỉ nguồn gốc',
                translation: 'Tôi đến từ Việt Nam.',
              },
            },
            {
              id: 'ex_a1_greet_05_008',
              type: 'fill_blank',
              content: {
                sentence: '_____ are you from?',
                correctAnswers: ['Where'],
                hint: 'Từ hỏi về địa điểm',
                translation: 'Bạn đến từ đâu?',
              },
            },
          ],
        },
      ],
    },
  ],
};
