// File: netlify/functions/linkedinData.js
// Vikash AI — Verified LinkedIn Profile, Certifications, Projects, Skills & Posts Archive
// 👉 जब भी अपने LinkedIn Followers अपडेट करने हों, नीचे followersCount में नंबर लिख दें (या Admin -> AI Memory से जोड़ें)।

export const VIKASH_LINKEDIN_DATA = {
  profile: {
    fullName: 'Vikash Kumar Gupta',
    headline: 'MERN Stack Developer | B.Tech AIML Student | Open to Internship',
    industry: 'Software Development',
    location: 'Barabanki, Uttar Pradesh, India',
    joinedDate: 'October 10, 2023',
    followersCount: null, // Example: '500+' or 650 (leave null if updating via Admin Memory)
    about:
      'I am a B.Tech student in Artificial Intelligence & Machine Learning with a strong interest in Full-Stack Web Development. I specialize in the MERN Stack, including React.js, Node.js, Express.js, and MongoDB, and enjoy building scalable, user-friendly web applications. Currently, I am developing real-world projects to strengthen my backend and frontend development skills while continuously learning modern web technologies. I am actively seeking MERN Stack Developer Internship opportunities where I can contribute, learn from experienced developers, and grow as a software engineer.'
  },

  internships: [
    {
      role: 'Full Stack Development Intern',
      organization: 'VerveBridge',
      duration: '4 Weeks (July 1, 2024 – July 30, 2024)',
      highlights: 'Selected for a 4-week Full Stack Development internship focused on practical skill development and real-world tasks.'
    }
  ],

  certifications: [
    {
      name: 'Employability Skills',
      authority: 'Wadhwani Foundation (Directorate of Technical Education, Uttar Pradesh)',
      date: 'Jun 2024',
      licenseNumber: '666bc271a6df4036c03efa79',
      verifyUrl: 'https://web.certificate.wfglobal.org/en/certificate?certificateId=666bc271a6df4036c03efa79'
    },
    {
      name: 'Bootcamp on Python and Artificial Intelligence',
      authority: 'DevTown',
      date: 'Jan 2024',
      licenseNumber: '2fP1Kd',
      verifyUrl: 'https://cert.devtown.in/verify/2fP1Kd'
    },
    {
      name: 'Online Cyber Security Awareness Program',
      authority: 'SLOG Solutions Pvt. Ltd.',
      date: 'Sep 2023',
      licenseNumber: '',
      verifyUrl: ''
    },
    {
      name: 'Summer Training on "Asp .Net with MVC Framework"',
      authority: 'MECATREDZ TECHNOLOGY PVT LTD',
      date: 'Jul 2023',
      licenseNumber: '',
      verifyUrl: '',
      award: 'Honored with Best Performer Award during summer training'
    },
    {
      name: 'Certificate of Webinar Completion',
      authority: 'Techpile Technology Pvt. Ltd.',
      date: 'Dec 2022',
      licenseNumber: '',
      verifyUrl: ''
    },
    {
      name: 'Summer Training on "Python with Django"',
      authority: 'Softpro India Computer Technologies (P) Ltd.',
      date: 'Jul 2022',
      licenseNumber: '',
      verifyUrl: ''
    }
  ],

  projects: [
    {
      title: 'Kshirsagar Restaurant Backend API',
      duration: 'May 2026 – Ongoing',
      techStack: 'React.js (Ongoing), Node.js, Express.js, MongoDB, JavaScript, REST APIs, Postman, Git',
      description:
        'Developing a scalable restaurant management backend using Node.js, Express.js, and MongoDB. Designed RESTful APIs for menu, category, order, and customer management; implemented MongoDB schemas & CRUD operations following MVC architecture; tested APIs with Postman; integrating with React.js frontend for a complete MERN Stack application.'
    },
    {
      title: 'Anand Classes',
      duration: 'Nov 2023 – Dec 2023',
      techStack: 'ASP.NET MVC, C#, MySQL, HTML, CSS, JavaScript, jQuery, Bootstrap',
      description:
        'Educational web application providing personalized student dashboards (create, edit, view), dynamic gallery, comprehensive study material access, and seamless email integration.'
    },
    {
      title: 'E-Village Portal',
      duration: 'Aug 2023 – Sep 2023',
      techStack: 'ASP.NET MVC, C#, MySQL, HTML5, CSS3, JavaScript, jQuery',
      description:
        'Community empowerment web platform delivering real-time village statistics and vital updates, with admin controls, personalized user dashboards, authentication, authorization, and email integration.'
    },
    {
      title: 'Online Shopping System',
      duration: 'Jul 2022 – Aug 2022',
      techStack: 'Python, Django / Web Technologies',
      description:
        'Web software developed to streamline and modernize manual shopping workflows and reduce operational hardships.'
    }
  ],

  education: [
    {
      degree: 'Bachelor of Technology (B.Tech AIML)',
      university: 'Dr. A.P.J. Abdul Kalam Technical University (AKTU), Lucknow',
      institute: 'Sagar Institute of Technology and Management, Barabanki, Uttar Pradesh',
      duration: 'Sep 2025 – Aug 2028'
    },
    {
      degree: 'Diploma',
      university: 'Board of Technical Education, Uttar Pradesh (BTEUP)',
      institute: 'Government Polytechnic Unnao, Uttar Pradesh',
      duration: 'Aug 2021 – Jul 2024'
    },
    {
      degree: 'High School',
      university: 'Uttar Pradesh State Board of High School and Intermediate Education (UPMSP)',
      institute: 'S.D.N. Higher Secondary School, Pachrukhiya, Deoria, Uttar Pradesh',
      duration: 'Apr 2019 – Mar 2021'
    }
  ],

  skills: [
    'MERN Stack',
    'React.js',
    'Node.js',
    'Express.js',
    'MongoDB',
    'JavaScript',
    'REST APIs',
    'Tailwind CSS',
    'Full-Stack Development',
    'Back-End Web Development',
    'Web Development',
    'Responsive Web Design',
    'Data Structures',
    'Python (Programming Language)',
    'Django',
    'Artificial Intelligence (AI)',
    'Cybersecurity',
    'MySQL',
    'Git',
    'GitHub',
    'ASP.NET MVC',
    '.NET',
    'C#',
    'C',
    'HTML5',
    'CSS',
    'Model-View-Controller (MVC)',
    'Bootstrap',
    'English',
    'Communication'
  ],

  // 👉 LinkedIn Part-2 (Shares.csv) आने पर बाकी नई पोस्ट्स भी इसी लिस्ट में सबसे ऊपर जोड़ सकते हैं।
  posts: [
    {
      date: '2024-06-30',
      topic: 'VerveBridge Full Stack Development Internship Selection',
      summary:
        'Announced selection for a 4-week Full Stack Development internship at VerveBridge (July 1, 2024 to July 30, 2024), focused on practical skill development and industry collaboration.'
    },
    {
      date: '2024-06-14',
      topic: 'Employability Skills Certification — Wadhwani Foundation',
      summary:
        'Shared successful completion of the "Employability Skills" course from the Directorate of Technical Education Uttar Pradesh, certified by the Wadhwani Foundation.'
    },
    {
      date: '2024-01-31',
      topic: 'Best Performer Award — Mecatredz Technology',
      summary:
        'Shared being honored with the Best Performer Award at Mecatredz Technology during summer training.'
    },
    {
      date: '2024-01-31',
      topic: 'Summer Training Completion — Softpro India (Python with Django)',
      summary:
        'Shared successful completion of summer training at Softpro India Computer Technologies Pvt. Ltd. in Python with Django.'
    }
  ],

  companiesFollowed: {
    totalCount: 60,
    notable: [
      'OpenAI',
      'ChatGPT',
      'Google',
      'Google Cloud',
      'Google for Developers',
      'Amazon Web Services (AWS)',
      'Microsoft',
      'GitHub',
      'Visual Studio Code',
      'Tata Consultancy Services (TCS)',
      'Infosys',
      'Wipro',
      'AKTU Lucknow',
      'BTEUP',
      'Softpro India',
      'DevTown'
    ]
  }
};