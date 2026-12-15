// Generated from openapi.json by `bun run generate:api`. Do not edit.

export interface paths {
    "/api/about": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The about page as the editor opens it: its draft if there is one */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The about page */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AboutPage"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/about/draft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Save the editor's copy */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        doc: components["schemas"]["Doc"];
                        expectedUpdatedAt: number | null;
                    };
                };
            };
            responses: {
                /** @description The draft's new timestamp */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            updatedAt: number;
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/about/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Commit the draft */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/api-keys": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The API keys, newest first (never the keys themselves) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The API keys */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            keys: components["schemas"]["ApiKey"][];
                        };
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        /** Create an API key; the response is the only time the key is shown */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": components["schemas"]["NewApiKey"];
                };
            };
            responses: {
                /** @description The new key's details, and the key itself */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["CreatedApiKey"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/api-keys/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Revoke an API key: it stops working at once */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Where GitHub sends the browser back after authorizing */
        get: {
            parameters: {
                query?: {
                    code?: string;
                    error?: string;
                    state?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description To the page that asked for login, or /login?error=… */
                302: {
                    headers: {
                        Location: string;
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Start logging in with GitHub (a page navigation, not a fetch) */
        get: {
            parameters: {
                query?: {
                    next?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description To GitHub, or to `next` when login is off */
                302: {
                    headers: {
                        Location: string;
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** End this browser's session */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/logout-everywhere": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** End every session, on every device */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/auth/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Whether login is on, and who is logged in */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The login state */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["AuthSession"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/categories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** The category tree and how many posts (drafts included) each category holds */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The categories */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["CategoryOverview"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/categories/operations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Apply operations to categories and posts, all or none, in one commit; changes of what is on the site need confirmVisibility */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @default false */
                        confirmVisibility?: boolean;
                        operations: components["schemas"]["OrganizeOperation"][];
                    };
                };
            };
            responses: {
                /** @description Applied, or what needs confirming first */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["OrganizeResult"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/links": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** content/links.json */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The friend links */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["LinksFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        /** Validate and commit content/links.json */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        data: components["schemas"]["Links"];
                        /** @description Blob sha; null: no file yet */
                        sha: string | null;
                    };
                };
            };
            responses: {
                /** @description Saved */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SavedFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/media": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Upload an image to object storage */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "multipart/form-data": {
                        /** Format: binary */
                        file: string;
                        /**
                         * @description 1: an unguessable name, for images of locked posts
                         * @enum {string}
                         */
                        private?: "1";
                    };
                };
            };
            responses: {
                /** @description The image's public URL */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["UploadedMedia"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Not configured */
                503: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/notes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A page of notes, newest first */
        get: {
            parameters: {
                query?: {
                    cursor?: string;
                    limit?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description A page of notes */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["NoteSummary"][];
                            next: string | null;
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        /** Publish a new note */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        doc: components["schemas"]["Doc"];
                        /** @default [] */
                        tags?: string[];
                    };
                };
            };
            responses: {
                /** @description The new note */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Note"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/notes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** One note with its document */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The note */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Note"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        /** Replace a note's document and tags */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        doc: components["schemas"]["Doc"];
                        /** @default [] */
                        tags?: string[];
                    };
                };
            };
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        post?: never;
        /** Delete a note */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/notices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** content/notices.json */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The notices */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["NoticesFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        /** Validate and commit content/notices.json */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        data: components["schemas"]["Notices"];
                        /** @description Blob sha; null: no file yet */
                        sha: string | null;
                    };
                };
            };
            responses: {
                /** @description Saved */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SavedFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/post-refs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Titles of referenced posts; null for posts that are not published */
        get: {
            parameters: {
                query: {
                    /** @description Post ids, comma separated */
                    ids: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description One item per id */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["ResolvedReference"][];
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/post-refs/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Published posts to reference, matching a query */
        get: {
            parameters: {
                query?: {
                    limit?: number;
                    q?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Matching posts */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["ReferableItem"][];
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Posts and drafts, most recently edited first */
        get: {
            parameters: {
                query?: {
                    /** @description A category id (subcategories included), or "none" */
                    category?: string;
                    limit?: number;
                    offset?: number | null;
                    q?: string;
                    status?: "all" | "draft" | "published" | "changed";
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description A page of posts */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["PostSummary"][];
                            total: number;
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        /** Start a new draft, empty but for the fields given */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: {
                content: {
                    "application/json": components["schemas"]["NewPost"];
                };
            };
            responses: {
                /** @description The new post's id and draft timestamp */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            updatedAt: number;
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A post as the editor opens it: its draft if there is one */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The post */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["PostDetail"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        /** Delete the published file and the draft */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        /** Change some fields of the post's draft (started from the published post if needed) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @description The draft timestamp last read; null when there was no draft */
                        expectedUpdatedAt: number | null;
                        fields: components["schemas"]["PostFields"];
                    };
                };
            };
            responses: {
                /** @description The draft's new timestamp */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            updatedAt: number;
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/posts/{id}/backlinks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Published posts and notes that reference a post */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Newest first */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["Backlink"][];
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts/{id}/draft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Save the editor's copy */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        expectedUpdatedAt: number | null;
                        post: components["schemas"]["PostDraft"];
                    };
                };
            };
            responses: {
                /** @description The draft's new timestamp */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            updatedAt: number;
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        post?: never;
        /** Drop the draft of a published post */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts/{id}/markdown": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** A post as a Markdown file: its draft if there is one, with front matter */
        get: {
            parameters: {
                query?: {
                    /** @description Inline HTML for what Markdown cannot say (default); false: plain Markdown, the content without the styling */
                    html?: "true" | "false";
                };
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The file */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["MarkdownFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Validate the draft and commit it */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        message?: string;
                    };
                };
            };
            responses: {
                /** @description The commit */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            commit: string;
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts/{id}/restore": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Put a published version into the draft */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        commit: string;
                    };
                };
            };
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description No such resource */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts/{id}/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Published versions of a post, newest first */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The revisions */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            revisions: components["schemas"]["Revision"][];
                        };
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/posts/{id}/unpublish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Remove the published file, keeping the post as a draft */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    /** @description A post or note id */
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Done, no body */
                204: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Render a document the way the site does */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        doc: components["schemas"]["Doc"];
                    };
                };
            };
            responses: {
                /** @description The rendered document */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["Preview"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/series": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** content/series.json */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The series */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SeriesFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        /** Validate and commit content/series.json; a series with published posts stays */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        data: components["schemas"]["SeriesList"];
                        /** @description Blob sha; null: no file yet */
                        sha: string | null;
                    };
                };
            };
            responses: {
                /** @description Saved */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SavedFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/site": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** content/site.json, or the defaults while there is none */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The site settings */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SiteFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        /** Validate and commit content/site.json */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        data: components["schemas"]["Site"];
                        /** @description Blob sha; null: no file yet */
                        sha: string | null;
                    };
                };
            };
            responses: {
                /** @description Saved */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["SavedFile"];
                    };
                };
                /** @description Invalid input or content */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description Changed elsewhere since it was read (draft_conflict or content_conflict), or the content is in a newer format than this studio knows (content_format_too_new) */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Where content goes and how the last site build went */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description The status */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["StudioStatus"];
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/tags": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Tags on posts and drafts, most used first */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Tags in use */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            items: components["schemas"]["TagCount"][];
                        };
                    };
                };
                /** @description Nobody identified (unauthorized), or the API key is unknown, revoked (invalid_api_key) or expired (api_key_expired) */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
                /** @description The API key's access level is below what this route needs (insufficient_access) */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": components["schemas"]["ErrorResponse"];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AboutPage: {
            doc: components["schemas"]["Doc"];
            draftUpdatedAt: number | null;
            published: boolean;
        };
        ApiKey: {
            /** @enum {string} */
            access: "read" | "write" | "publish";
            createdAt: string;
            expired: boolean;
            /** @description Null: never expires */
            expiresAt: string | null;
            id: string;
            lastUsedAt: string | null;
            name: string;
            /** @description The key's first characters, to tell keys apart */
            prefix: string;
        };
        AuthSession: {
            /** @enum {string} */
            mode: "github" | "off";
            user: {
                githubId: number;
                login: string;
            } | null;
        };
        Backlink: {
            date: string;
            id: string;
            /** @enum {string} */
            kind: "post" | "note";
            title: string;
        };
        Category: {
            id: string;
            name: string;
            /** @default null */
            parent: string | null;
            /** @default false */
            private: boolean;
            slug: string;
        };
        CategoryOverview: {
            categories: components["schemas"]["Category"][];
            /** @description Posts in each category itself, subcategories not counted */
            counts: {
                [key: string]: number;
            };
            total: number;
            uncategorized: number;
        };
        CreatedApiKey: {
            key: components["schemas"]["ApiKey"];
            secret: string;
        };
        Doc: {
            attrs?: {
                [key: string]: unknown;
            };
            content?: components["schemas"]["DocNode"][];
            /** @enum {string} */
            type: "doc";
        };
        DocNode: {
            attrs?: {
                [key: string]: unknown;
            };
            content?: components["schemas"]["DocNode"][];
            marks?: {
                attrs?: {
                    [key: string]: unknown;
                };
                type: string;
            }[];
            text?: string;
            type: string;
        };
        ErrorResponse: {
            /** @description Machine-readable error code */
            error: string;
            /** @description What went wrong, for the author (Chinese) */
            message: string;
        };
        Links: {
            /** Format: uri */
            avatar?: string;
            /** @default  */
            description: string;
            name: string;
            /** Format: uri */
            url: string;
        }[];
        LinksFile: {
            data: components["schemas"]["Links"];
            /** @description Blob sha; null: no file yet */
            sha: string | null;
        };
        MarkdownFile: {
            filename: string;
            markdown: string;
        };
        NewApiKey: {
            /** @enum {string} */
            access: "read" | "write" | "publish";
            /**
             * Format: date-time
             * @description When it stops working; null: never; absent: in 90 days
             */
            expiresAt?: string | null;
            name: string;
        };
        NewPost: {
            category?: string | null;
            doc?: components["schemas"]["Doc"];
            slug?: string;
            summary?: string;
            tags?: string[];
            title?: string;
        };
        Note: {
            /** Format: date-time */
            createdAt: string;
            doc: components["schemas"]["Doc"];
            id: string;
            /** @default [] */
            tags: string[];
        };
        NoteSummary: {
            createdAt: string;
            excerpt: string;
            id: string;
            images: number;
            tags: string[];
        };
        Notices: {
            /** Format: date-time */
            endsAt?: string;
            href?: string;
            id: string;
            /** Format: date-time */
            startsAt?: string;
            text: string;
        }[];
        NoticesFile: {
            data: components["schemas"]["Notices"];
            /** @description Blob sha; null: no file yet */
            sha: string | null;
        };
        OrganizedItem: {
            id: string;
            title: string;
        };
        OrganizeOperation: {
            id: string;
            /** @description Position among the new siblings */
            index: number;
            name: string;
            parent: string | null;
            slug: string;
            /** @enum {string} */
            type: "createCategory";
        } | {
            id: string;
            name?: string;
            private?: boolean;
            slug?: string;
            /** @enum {string} */
            type: "updateCategory";
        } | {
            id: string;
            /** @description Position among the new siblings */
            index: number;
            parent: string | null;
            /** @enum {string} */
            type: "moveCategory";
        } | {
            id: string;
            /** @enum {string} */
            type: "deleteCategory";
        } | {
            category: string | null;
            ids: string[];
            /** @enum {string} */
            type: "movePosts";
        };
        OrganizeResult: {
            categories: components["schemas"]["Category"][];
            /** @description Null: only drafts moved */
            commit: string | null;
            /** @enum {string} */
            status: "applied";
        } | {
            impact: {
                /** @description Published posts leaving the site */
                hidden: components["schemas"]["OrganizedItem"][];
                /** @description Public posts and notes referencing a hidden post */
                referencing: components["schemas"]["OrganizedItem"][];
                /** @description Published posts appearing on it */
                shown: components["schemas"]["OrganizedItem"][];
            };
            /** @enum {string} */
            status: "confirm";
        };
        PostDetail: {
            /** @description Old slugs that redirect to the post */
            aliases: string[];
            category: string | null;
            draftUpdatedAt: number | null;
            post: components["schemas"]["PostDraft"];
            private: boolean;
            /** @enum {string} */
            status: "draft" | "published" | "changed";
        };
        PostDraft: {
            comments: boolean;
            cover: string | null;
            doc: components["schemas"]["Doc"];
            encryption: {
                group: string;
            } | null;
            id: string;
            pinned: boolean;
            publishedAt: string | null;
            /** @default null */
            series: string | null;
            slug: string;
            /** @default true */
            staleNotice: boolean;
            summary: string;
            tags: string[];
            title: string;
        };
        PostFields: {
            doc?: components["schemas"]["Doc"];
            slug?: string;
            summary?: string;
            tags?: string[];
            title?: string;
        };
        PostSummary: {
            category: string | null;
            editedAt: string;
            encrypted: boolean;
            id: string;
            pinned: boolean;
            /** @description In a private category: never on the site */
            private: boolean;
            publishedAt: string | null;
            slug: string;
            /** @enum {string} */
            status: "draft" | "published" | "changed";
            tags: string[];
            title: string;
        };
        Preview: {
            css: string;
            darkTheme: string;
            html: string;
            lightTheme: string;
            wordCount: number;
        };
        ReferableItem: {
            id: string;
            private: boolean;
            publishedAt: string;
            slug: string;
            title: string;
        };
        ResolvedReference: {
            id: string;
            slug: string | null;
            title: string | null;
        };
        Revision: {
            commit: string;
            date: string;
            message: string;
        };
        SavedFile: {
            sha: string;
        };
        SeriesFile: {
            data: components["schemas"]["SeriesList"];
            /** @description Blob sha; null: no file yet */
            sha: string | null;
        };
        SeriesList: {
            /** @default  */
            description: string;
            id: string;
            slug: string;
            title: string;
        }[];
        Site: {
            /** @default  */
            author: string;
            /** @default  */
            description: string;
            /** @default [] */
            encryptionGroups: {
                /** @default  */
                hint: string;
                id: string;
            }[];
            /** @default  */
            footer: string;
            /** @default null */
            giscus: {
                category: string;
                categoryId: string;
                repo: string;
                repoId: string;
            } | null;
            /** @default null */
            icp: {
                text: string;
                /** Format: uri */
                url?: string;
            } | null;
            /** @default  */
            intro: string;
            /** @default [] */
            social: {
                /**
                 * @default link
                 * @enum {string}
                 */
                icon: "github" | "x" | "email" | "telegram" | "bilibili" | "youtube" | "mastodon" | "bluesky" | "linkedin" | "weibo" | "globe" | "link";
                label: string;
                url: string;
            }[];
            /** @default UTC */
            timezone: string;
            /** @default stdout */
            title: string;
        };
        SiteFile: {
            data: components["schemas"]["Site"];
            /** @description Blob sha; null: no file yet */
            sha: string | null;
        };
        StudioStatus: {
            deploy: {
                commit?: string;
                /** @enum {string} */
                state: "queued" | "running" | "success" | "failure" | "unknown";
                updatedAt?: string;
                url?: string;
            } | null;
            media: boolean;
            repo: string;
            store: string;
        };
        TagCount: {
            name: string;
            posts: number;
        };
        UploadedMedia: {
            url: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
