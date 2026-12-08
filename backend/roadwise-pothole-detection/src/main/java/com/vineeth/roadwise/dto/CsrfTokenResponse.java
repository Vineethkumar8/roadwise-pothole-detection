package com.vineeth.roadwise.dto;

public class CsrfTokenResponse {
    private final String headerName;
    private final String token;

    public CsrfTokenResponse(String headerName, String token) {
        this.headerName = headerName;
        this.token = token;
    }

    public String getHeaderName() { return headerName; }
    public String getToken() { return token; }
}
