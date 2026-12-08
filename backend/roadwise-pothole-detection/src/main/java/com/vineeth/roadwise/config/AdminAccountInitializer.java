package com.vineeth.roadwise.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import com.vineeth.roadwise.entity.AppUser;
import com.vineeth.roadwise.repository.AppUserRepository;

@Component
public class AdminAccountInitializer implements ApplicationRunner {
    private final AppUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final String username;
    private final String password;

    public AdminAccountInitializer(
            AppUserRepository users,
            PasswordEncoder passwordEncoder,
            @Value("${roadwise.admin.username:admin}") String username,
            @Value("${roadwise.admin.password:admin}") String password
    ) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.username = username;
        this.password = password;
    }

    @Override
    public void run(ApplicationArguments args) {
        AppUser admin = users.findByUsername(username)
                .orElseGet(() -> new AppUser(username, "", "ADMIN"));
        admin.setPassword(passwordEncoder.encode(password));
        admin.setRole("ADMIN");
        users.save(admin);
    }
}
