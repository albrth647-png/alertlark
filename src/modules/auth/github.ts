export interface GitHubIdentity {
  id: number;
  login: string;
  email: string | null;
}

export interface GitHubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

export interface GitHubClient {
  exchangeCode(input: {
    code: string;
    redirectUri: string;
    clientId: string;
    clientSecret: string;
  }): Promise<string | null>;
  getUser(accessToken: string): Promise<GitHubIdentity | null>;
  getEmails(accessToken: string): Promise<GitHubEmail[] | null>;
}

const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';
const GITHUB_EMAILS_URL = 'https://api.github.com/user/emails';
const GITHUB_HEADERS = {
  accept: 'application/vnd.github+json',
  'user-agent': 'AlertLark',
};

export const realGitHubClient: GitHubClient = {
  async exchangeCode({ code, redirectUri, clientId, clientSecret }) {
    try {
      const response = await fetch(GITHUB_TOKEN_URL, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'user-agent': 'AlertLark',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { access_token?: unknown };
      return typeof data.access_token === 'string' && data.access_token.length > 0
        ? data.access_token
        : null;
    } catch {
      return null;
    }
  },

  async getUser(accessToken) {
    try {
      const response = await fetch(GITHUB_USER_URL, {
        headers: { ...GITHUB_HEADERS, authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        id?: unknown;
        login?: unknown;
        email?: unknown;
      };
      if (typeof data.id !== 'number' || typeof data.login !== 'string') return null;
      return {
        id: data.id,
        login: data.login,
        email: typeof data.email === 'string' ? data.email : null,
      };
    } catch {
      return null;
    }
  },

  async getEmails(accessToken) {
    try {
      const response = await fetch(GITHUB_EMAILS_URL, {
        headers: { ...GITHUB_HEADERS, authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) return null;
      const data: unknown = await response.json();
      if (!Array.isArray(data)) return null;
      return data.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const record = item as { email?: unknown; primary?: unknown; verified?: unknown };
        if (typeof record.email !== 'string') return [];
        return [
          {
            email: record.email,
            primary: record.primary === true,
            verified: record.verified === true,
          },
        ];
      });
    } catch {
      return null;
    }
  },
};
