package com.vineeth.roadwise.controller;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.vineeth.roadwise.dto.AuthResponse;
import com.vineeth.roadwise.dto.CsrfTokenResponse;
import com.vineeth.roadwise.dto.RegistrationRequest;
import com.vineeth.roadwise.entity.AppUser;
import com.vineeth.roadwise.service.AccountService;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AccountService accounts;

    public AuthController(AccountService accounts) {
        this.accounts = accounts;
    }

    @GetMapping("/csrf")
    public CsrfTokenResponse csrfToken(CsrfToken csrfToken) {
        return new CsrfTokenResponse(csrfToken.getHeaderName(), csrfToken.getToken());
    }

    @GetMapping("/me")
    public AuthResponse me(@AuthenticationPrincipal AppUser user) {
        return new AuthResponse(user.getUsername(), user.getRole());
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegistrationRequest request) {
        AppUser user = accounts.register(request);
        return new AuthResponse(user.getUsername(), user.getRole());
    }
}
