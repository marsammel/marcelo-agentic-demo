package com.example.gps;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

/** The layers only point downwards: web, then service, then domain. */
class ArchitectureTest {

    private static final JavaClasses APP = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.example.gps");

    @Test
    void domain_does_not_depend_on_service_or_web() {
        noClasses().that().resideInAPackage("..gps.domain..")
                .should().dependOnClassesThat().resideInAnyPackage("..gps.service..", "..gps.web..")
                .check(APP);
    }

    @Test
    void service_does_not_depend_on_web() {
        noClasses().that().resideInAPackage("..gps.service..")
                .should().dependOnClassesThat()
                .resideInAnyPackage("..gps.web..", "org.springframework.web..", "org.springframework.http..", "jakarta.servlet..")
                .check(APP);
    }

    @Test
    void web_does_not_reach_the_database_itself() {
        noClasses().that().resideInAPackage("..gps.web..")
                .should().dependOnClassesThat().haveFullyQualifiedName("jakarta.persistence.EntityManager")
                .check(APP);
    }
}
