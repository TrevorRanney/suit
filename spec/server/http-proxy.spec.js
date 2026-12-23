const http = require('http');
const HttpProxy = require('../../lib/http-proxy');

beforeEach(() => {
    spyOn(console, 'warn').and.callThrough(); // ✅ Ensure real logging happens
});

describe("HttpProxy respond function", () => {
    it("should skip invalid headers and not crash", (done) => {
        const proxy = new HttpProxy('127.0.0.1', 8080);

        // Mock request with an invalid header
        const mockRequest = jasmine.createSpyObj('request', ['pipe', 'on']);
        mockRequest.on.and.callFake(() => {});
        mockRequest.headers = {
            " accept": "text/html", // ✅ Invalid header (leading space) -> will get trimmed
            "valid-header": "application/json",
            // " accept": "text/html", // ✅ Invalid header (leading space)
        };
        mockRequest.method = "GET";
        mockRequest.url = "/test";
        mockRequest.pipe.and.callFake(() => {});
        mockRequest.connection = { remoteAddress: "127.0.0.1" };

        // Mock response
        const mockResponse = jasmine.createSpyObj('response', ['writeHead', 'end', 'on']);
        mockResponse.writeHead.and.callFake(() => {});
        mockResponse.end.and.callFake(() => {});
        mockResponse.on.and.callFake(() => {});

        // Spy on http.request to prevent real network calls
        spyOn(http, 'request').and.callFake((options, callback) => {
            expect(options.headers[" accept"]).toBeUndefined(); // ✅ Ensure invalid header is removed
            expect(options.headers["valid-header"]).toEqual("application/json");

            // Fake server response
            const fakeResponse = jasmine.createSpyObj('newRes', ['pipe']);
            fakeResponse.statusCode = 200;
            fakeResponse.headers = { "content-type": "text/plain" };

            callback(fakeResponse);
            return { on: () => {}, end: () => {} };
        });

        // Call the respond function
        proxy.respond(mockRequest, mockResponse);

        // **Debugging Log to Confirm Console.WARN**
        setTimeout(() => {
            console.log("[DEBUG] console.warn calls:", console.warn.calls.allArgs()); // ✅ Add debug log
            expect(console.warn).toHaveBeenCalledWith(jasmine.stringMatching(/Invalid header detected/));
            expect(mockResponse.writeHead).toHaveBeenCalledWith(200, jasmine.any(Object));
            expect(mockResponse.end).not.toHaveBeenCalledWith(500);
            done();
        }, 50);
    });
});
