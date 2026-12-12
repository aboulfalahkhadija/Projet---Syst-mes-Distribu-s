package me.aboulfalah.khadija.ebankbot;

import org.springframework.beans.factory.support.BeanDefinitionRegistryPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class EbankBotApplication {

    public static void main(String[] args) {
        SpringApplication.run(EbankBotApplication.class, args);
    }

    @Bean
    public static BeanDefinitionRegistryPostProcessor disableExternalDiscordStarterBot() {
        return registry -> {
            for (String beanName : registry.getBeanDefinitionNames()) {
                var bd = registry.getBeanDefinition(beanName);
                String className = bd.getBeanClassName();
                if (beanName.startsWith("com.zgamelogic.discord")
                        || (className != null && className.startsWith("com.zgamelogic.discord"))) {
                    registry.removeBeanDefinition(beanName);
                }
            }
        };
    }

}
