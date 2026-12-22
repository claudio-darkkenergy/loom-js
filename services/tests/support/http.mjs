/** A request as Vercel hands it over, with `body` already read. */
export const createRequest = ({
    body,
    headers = {},
    method = 'POST'
} = {}) => ({ body, headers, method });

/** A request whose `body` getter throws, as Vercel's does on invalid JSON. */
export const createUnreadableRequest = () => ({
    get body() {
        throw new Error('Invalid JSON');
    },
    headers: { 'content-type': 'application/json' },
    method: 'POST'
});

/** Records what a handler answers. Header names are stored in lower case. */
export const createResponse = () => {
    const response = {
        body: undefined,
        ended: false,
        headers: {},
        statusCode: undefined,
        end() {
            response.ended = true;

            return response;
        },
        json(body) {
            response.body = body;

            return response.end();
        },
        setHeader(name, value) {
            response.headers[name.toLowerCase()] = value;

            return response;
        },
        status(statusCode) {
            response.statusCode = statusCode;

            return response;
        }
    };

    return response;
};
