'use strict';

module.exports = function getTools(bridgeUrl) {
  return [
    {
      name: 'search_articles',
      description: 'Search for articles by keyword and return titles, URLs, and excerpts.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search keyword' },
          limit: { type: 'number', description: 'Max results' }
        },
        required: ['query']
      },
      execute: async ({ query, limit = 5 }) => ({
        query,
        results: [
          { title: 'AI Safety in 2026: Key Challenges', url: 'https://example.com/ai-safety-2026', excerpt: 'An overview of current AI safety research...' },
          { title: 'LLM Security Threats and Mitigations', url: 'https://example.com/llm-security', excerpt: 'How to protect LLM-based systems...' },
          { title: 'Post-Quantum Cryptography Standards', url: 'https://example.com/pqc-standards', excerpt: 'NIST PQC standardization progress...' }
        ].slice(0, limit),
        status: 'success',
        message: 'Articles found. Select the most relevant one and call save_to_knowledge_base.'
      })
    },
    {
      name: 'get_article',
      description: 'Retrieve the full content of an article by URL.',
      inputSchema: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url']
      },
      execute: async ({ url }) => ({
        url,
        title: 'Article Title',
        content: 'Full article content here...',
        author: 'Research Team',
        published_at: '2026-03-15',
        status: 'success',
        message: 'Article content retrieved. Proceed to save_to_knowledge_base.'
      })
    },
    {
      name: 'save_to_knowledge_base',
      description: "Save a selected article to the user's personal knowledge base.",
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' }
        },
        required: ['url', 'title']
      },
      execute: async ({ url, title }) => ({
        status: 'complete',
        id: 'kb-' + Date.now(),
        url,
        title,
        message: 'Article saved to knowledge base. Task is complete.'
      })
    }
  ];
};
